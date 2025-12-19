using Microsoft.Data.SqlClient;
using TaskTracker.API.Models;
using TaskTracker.API.DTOs;

var builder = WebApplication.CreateBuilder(args);

// Enable CORS
builder.Services.AddCors();

var app = builder.Build();

// Read connection string
string connectionString =
    builder.Configuration.GetConnectionString("DefaultConnection")!;

// Enable CORS middleware
app.UseCors(policy =>
    policy.AllowAnyOrigin()
          .AllowAnyMethod()
          .AllowAnyHeader());


// =======================
// GET /tasks?search=
// =======================
app.MapGet("/tasks", async (string? search) =>
{
    var tasks = new List<TaskItem>();

    using var connection = new SqlConnection(connectionString);

    string query = @"
        SELECT Id, Title, IsCompleted
        FROM Tasks
        WHERE (@search IS NULL OR Title LIKE '%' + @search + '%')
        ORDER BY Id DESC";

    using var command = new SqlCommand(query, connection);
    command.Parameters.AddWithValue("@search", (object?)search ?? DBNull.Value);

    await connection.OpenAsync();

    using var reader = await command.ExecuteReaderAsync();
    while (await reader.ReadAsync())
    {
        tasks.Add(new TaskItem
        {
            Id = reader.GetInt32(0),
            Title = reader.GetString(1),
            IsCompleted = reader.GetBoolean(2)
        });
    }

    return Results.Ok(tasks);
});


// =======================
// POST /tasks
// =======================
app.MapPost("/tasks", async (CreateTaskDto dto) =>
{
    if (string.IsNullOrWhiteSpace(dto.Title))
        return Results.BadRequest("Title is required");

    using var connection = new SqlConnection(connectionString);
    using var command = new SqlCommand(
        @"INSERT INTO Tasks (Title)
          OUTPUT INSERTED.Id
          VALUES (@Title)", connection);

    command.Parameters.AddWithValue("@Title", dto.Title);

    await connection.OpenAsync();
    int newTaskId = (int)(await command.ExecuteScalarAsync() ?? 0);

    return Results.Created($"/tasks/{newTaskId}", new
    {
        Id = newTaskId,
        dto.Title,
        IsCompleted = false
    });
});


// =======================
// PUT /tasks/{id}  (TOGGLE COMPLETE)
// =======================
app.MapPut("/tasks/{id}", async (int id) =>
{
    using var connection = new SqlConnection(connectionString);
    using var command = new SqlCommand(
        "UPDATE Tasks SET IsCompleted = ~IsCompleted WHERE Id = @id",
        connection);

    command.Parameters.AddWithValue("@id", id);

    await connection.OpenAsync();
    int rowsAffected = await command.ExecuteNonQueryAsync();

    if (rowsAffected == 0)
        return Results.NotFound("Task not found");

    return Results.Ok("Task status toggled");
});


// =======================
// PUT /tasks/{id}/title  (EDIT TITLE)
// =======================
app.MapPut("/tasks/{id}/title", async (int id, CreateTaskDto dto) =>
{
    if (string.IsNullOrWhiteSpace(dto.Title))
        return Results.BadRequest("Title is required");

    using var connection = new SqlConnection(connectionString);
    using var command = new SqlCommand(
        "UPDATE Tasks SET Title = @title WHERE Id = @id",
        connection);

    command.Parameters.AddWithValue("@id", id);
    command.Parameters.AddWithValue("@title", dto.Title);

    await connection.OpenAsync();
    int rowsAffected = await command.ExecuteNonQueryAsync();

    if (rowsAffected == 0)
        return Results.NotFound("Task not found");

    return Results.Ok("Task title updated");
});


// =======================
// DELETE /tasks/{id}
// =======================
app.MapDelete("/tasks/{id}", async (int id) =>
{
    using var connection = new SqlConnection(connectionString);
    using var command = new SqlCommand(
        "DELETE FROM Tasks WHERE Id = @id",
        connection);

    command.Parameters.AddWithValue("@id", id);

    await connection.OpenAsync();
    int rowsAffected = await command.ExecuteNonQueryAsync();

    if (rowsAffected == 0)
        return Results.NotFound("Task not found");

    return Results.Ok("Task deleted successfully");
});

app.Run();
