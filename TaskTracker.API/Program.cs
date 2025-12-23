using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Data.SqlClient;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using TaskTracker.API.DTOs;
using TaskTracker.API.Helpers;

var builder = WebApplication.CreateBuilder(args);

// ================= SERVICES =================

// Initialize JwtHelper with configuration
JwtHelper.Initialize(builder.Configuration);

builder.Services.AddCors(options =>
{
    options.AddPolicy("CorsPolicy", policy =>
    {
        policy
            .WithOrigins(
                "http://localhost:3000",
                "https://mukesh-tasktracker-app-e2cvbgesawe8a3a4.centralindia-01.azurewebsites.net"
            )
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
.AddJwtBearer(opt =>
{
    opt.TokenValidationParameters = new()
    {
        ValidateIssuer = false,
        ValidateAudience = false,
        ValidateLifetime = true,
        IssuerSigningKey = JwtHelper.GetKey()
    };
});

builder.Services.AddAuthorization();

var app = builder.Build();

// ================= MIDDLEWARE =================
app.UseCors("CorsPolicy");
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();

string cs = builder.Configuration.GetConnectionString("DefaultConnection")!;

// ================= AUTH =================

// SIGNUP
app.MapPost("/auth/signup", async (SignupDto dto) =>
{
    // Validate input
    if (string.IsNullOrWhiteSpace(dto.Email))
        return Results.BadRequest("Email is required");

    if (string.IsNullOrWhiteSpace(dto.Password))
        return Results.BadRequest("Password is required");

    // Validate email format
    if (!dto.Email.Contains("@") || !dto.Email.Contains("."))
        return Results.BadRequest("Invalid email format");

    // Validate password length
    if (dto.Password.Length < 6)
        return Results.BadRequest("Password must be at least 6 characters");

    using var conn = new SqlConnection(cs);
    await conn.OpenAsync();

    // check duplicate
    var check = new SqlCommand(
        "SELECT COUNT(*) FROM Users WHERE Email=@e", conn);
    check.Parameters.AddWithValue("@e", dto.Email);

    if ((int)(await check.ExecuteScalarAsync() ?? 0) > 0)
        return Results.Conflict("Email already exists");

    string hash = BCrypt.Net.BCrypt.HashPassword(dto.Password);

    var cmd = new SqlCommand(
        "INSERT INTO Users (Email, PasswordHash) OUTPUT INSERTED.Id VALUES (@e,@p)",
        conn);

    cmd.Parameters.AddWithValue("@e", dto.Email);
    cmd.Parameters.AddWithValue("@p", hash);

    int userId = (int)(await cmd.ExecuteScalarAsync() ?? 0);

    return Results.Ok(new { token = JwtHelper.GenerateToken(userId) });
});

// LOGIN
app.MapPost("/auth/login", async (LoginDto dto) =>
{
    // Validate input
    if (string.IsNullOrWhiteSpace(dto.Identifier))
        return Results.BadRequest("Email is required");

    if (string.IsNullOrWhiteSpace(dto.Password))
        return Results.BadRequest("Password is required");

    using var conn = new SqlConnection(cs);
    await conn.OpenAsync();

    var cmd = new SqlCommand(
        "SELECT Id, PasswordHash FROM Users WHERE Email=@e",
        conn);

    cmd.Parameters.AddWithValue("@e", dto.Identifier);

    using var r = await cmd.ExecuteReaderAsync();
    if (!r.Read()) return Results.Unauthorized();

    int id = r.GetInt32(0);
    string hash = r.GetString(1);

    if (!BCrypt.Net.BCrypt.Verify(dto.Password, hash))
        return Results.Unauthorized();

    return Results.Ok(new { token = JwtHelper.GenerateToken(id) });
});

// GET USER PROFILE
app.MapGet("/auth/me", [Authorize] async (HttpContext ctx) =>
{
    int uid = int.Parse(ctx.User.FindFirst("userId")!.Value);

    using var conn = new SqlConnection(cs);
    var cmd = new SqlCommand("SELECT Email FROM Users WHERE Id=@id", conn);
    cmd.Parameters.AddWithValue("@id", uid);

    await conn.OpenAsync();
    using var r = await cmd.ExecuteReaderAsync();
    
    if (!r.Read()) return Results.NotFound();

    return Results.Ok(new { email = r.GetString(0) });
});

// ================= TASKS (AUTH) =================

app.MapGet("/tasks", [Authorize] async (HttpContext ctx, string? search) =>
{
    int uid = int.Parse(ctx.User.FindFirst("userId")!.Value);
    var list = new List<object>();

    using var conn = new SqlConnection(cs);
    using var cmd = new SqlCommand(
        @"SELECT Id, Title, IsCompleted, Category, Priority, DueDate, Notes, CompletedAt, CreatedAt, RecurrencePattern, NextRecurrence
          FROM Tasks 
          WHERE UserId=@u AND (@s IS NULL OR Title LIKE '%' + @s + '%')
          ORDER BY 
            CASE Priority 
              WHEN 'high' THEN 1 
              WHEN 'medium' THEN 2 
              WHEN 'low' THEN 3 
              ELSE 4 
            END,
            Id DESC", conn);

    cmd.Parameters.AddWithValue("@u", uid);
    cmd.Parameters.AddWithValue("@s", (object?)search ?? DBNull.Value);

    await conn.OpenAsync();
    using var r = await cmd.ExecuteReaderAsync();

    while (r.Read())
        list.Add(new { 
            id = r.GetInt32(0), 
            title = r.GetString(1), 
            isCompleted = r.GetBoolean(2),
            category = r.IsDBNull(3) ? null : r.GetString(3),
            priority = r.IsDBNull(4) ? null : r.GetString(4),
            dueDate = r.IsDBNull(5) ? (DateTime?)null : r.GetDateTime(5),
            notes = r.IsDBNull(6) ? null : r.GetString(6),
            completedAt = r.IsDBNull(7) ? (DateTime?)null : r.GetDateTime(7),
            createdAt = r.GetDateTime(8),
            recurrencePattern = r.IsDBNull(9) ? null : r.GetString(9),
            nextRecurrence = r.IsDBNull(10) ? (DateTime?)null : r.GetDateTime(10)
        });

    return Results.Ok(list);
});

app.MapPost("/tasks", [Authorize] async (HttpContext ctx, CreateTaskDto dto) =>
{
    // Validate input
    if (string.IsNullOrWhiteSpace(dto.Title))
        return Results.BadRequest("Task title is required");

    int uid = int.Parse(ctx.User.FindFirst("userId")!.Value);

    // Calculate next recurrence if pattern is set
    DateTime? nextRecurrence = null;
    if (!string.IsNullOrEmpty(dto.RecurrencePattern) && dto.RecurrencePattern != "none" && dto.DueDate.HasValue)
    {
        nextRecurrence = dto.RecurrencePattern switch
        {
            "daily" => dto.DueDate.Value.AddDays(1),
            "weekly" => dto.DueDate.Value.AddDays(7),
            "monthly" => dto.DueDate.Value.AddMonths(1),
            _ => null
        };
    }

    using var conn = new SqlConnection(cs);
    var cmd = new SqlCommand(
        @"INSERT INTO Tasks (Title, UserId, Category, Priority, DueDate, Notes, RecurrencePattern, NextRecurrence, CreatedAt) 
          VALUES (@t, @u, @c, @p, @d, @n, @r, @nr, GETDATE())", conn);

    cmd.Parameters.AddWithValue("@t", dto.Title);
    cmd.Parameters.AddWithValue("@u", uid);
    cmd.Parameters.AddWithValue("@c", (object?)dto.Category ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@p", (object?)dto.Priority ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@d", (object?)dto.DueDate ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@n", (object?)dto.Notes ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@r", (object?)dto.RecurrencePattern ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@nr", (object?)nextRecurrence ?? DBNull.Value);

    await conn.OpenAsync();
    await cmd.ExecuteNonQueryAsync();

    return Results.Ok();
});

app.MapPut("/tasks/{id}", [Authorize] async (HttpContext ctx, int id) =>
{
    int uid = int.Parse(ctx.User.FindFirst("userId")!.Value);

    using var conn = new SqlConnection(cs);
    var cmd = new SqlCommand(
        @"UPDATE Tasks 
          SET IsCompleted = ~IsCompleted, 
              CompletedAt = CASE WHEN IsCompleted = 0 THEN GETDATE() ELSE NULL END
          WHERE Id=@i AND UserId=@u", conn);

    cmd.Parameters.AddWithValue("@i", id);
    cmd.Parameters.AddWithValue("@u", uid);

    await conn.OpenAsync();
    await cmd.ExecuteNonQueryAsync();

    return Results.Ok();
});

app.MapPut("/tasks/{id}/edit", [Authorize] async (HttpContext ctx, int id, CreateTaskDto dto) =>
{
    // Validate input
    if (string.IsNullOrWhiteSpace(dto.Title))
        return Results.BadRequest("Task title is required");

    int uid = int.Parse(ctx.User.FindFirst("userId")!.Value);

    using var conn = new SqlConnection(cs);
    var cmd = new SqlCommand(
        @"UPDATE Tasks 
          SET Title=@t, Category=@c, Priority=@p, DueDate=@d, Notes=@n 
          WHERE Id=@i AND UserId=@u", conn);

    cmd.Parameters.AddWithValue("@t", dto.Title);
    cmd.Parameters.AddWithValue("@c", (object?)dto.Category ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@p", (object?)dto.Priority ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@d", (object?)dto.DueDate ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@n", (object?)dto.Notes ?? DBNull.Value);
    cmd.Parameters.AddWithValue("@i", id);
    cmd.Parameters.AddWithValue("@u", uid);

    await conn.OpenAsync();
    await cmd.ExecuteNonQueryAsync();

    return Results.Ok();
});

app.MapDelete("/tasks/{id}", [Authorize] async (HttpContext ctx, int id) =>
{
    int uid = int.Parse(ctx.User.FindFirst("userId")!.Value);

    using var conn = new SqlConnection(cs);
    var cmd = new SqlCommand(
        "DELETE FROM Tasks WHERE Id=@i AND UserId=@u", conn);

    cmd.Parameters.AddWithValue("@i", id);
    cmd.Parameters.AddWithValue("@u", uid);

    await conn.OpenAsync();
    await cmd.ExecuteNonQueryAsync();

    return Results.Ok();
});

// GUEST → USER SYNC
app.MapPost("/tasks/sync", [Authorize] async (HttpContext ctx, List<CreateTaskDto> tasks) =>
{
    if (tasks == null || tasks.Count == 0)
        return Results.BadRequest("No tasks to sync");

    int uid = int.Parse(ctx.User.FindFirst("userId")!.Value);

    using var conn = new SqlConnection(cs);
    await conn.OpenAsync();

    foreach (var t in tasks)
    {
        if (string.IsNullOrWhiteSpace(t.Title))
            continue; // Skip invalid tasks

        DateTime? nextRecurrence = null;
        if (!string.IsNullOrEmpty(t.RecurrencePattern) && t.RecurrencePattern != "none" && t.DueDate.HasValue)
        {
            nextRecurrence = t.RecurrencePattern switch
            {
                "daily" => t.DueDate.Value.AddDays(1),
                "weekly" => t.DueDate.Value.AddDays(7),
                "monthly" => t.DueDate.Value.AddMonths(1),
                _ => null
            };
        }

        var cmd = new SqlCommand(
            @"INSERT INTO Tasks (Title, UserId, Category, Priority, DueDate, Notes, RecurrencePattern, NextRecurrence, CreatedAt)
              VALUES (@t, @u, @c, @p, @d, @n, @r, @nr, GETDATE())",
            conn);

        cmd.Parameters.AddWithValue("@t", t.Title);
        cmd.Parameters.AddWithValue("@u", uid);
        cmd.Parameters.AddWithValue("@c", (object?)t.Category ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@p", (object?)t.Priority ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@d", (object?)t.DueDate ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@n", (object?)t.Notes ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@r", (object?)t.RecurrencePattern ?? DBNull.Value);
        cmd.Parameters.AddWithValue("@nr", (object?)nextRecurrence ?? DBNull.Value);

        await cmd.ExecuteNonQueryAsync();
    }

    return Results.Ok();
});

app.MapFallbackToFile("/index.html");

app.Urls.Add("http://0.0.0.0:8080");

app.Run();
