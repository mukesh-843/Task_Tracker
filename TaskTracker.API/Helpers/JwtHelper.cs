using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;

namespace TaskTracker.API.Helpers;

public static class JwtHelper
{
    private static IConfiguration? _configuration;

    public static void Initialize(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public static SymmetricSecurityKey GetKey()
    {
        var secret = _configuration?["Jwt:SecretKey"] 
            ?? throw new InvalidOperationException("JWT Secret Key is not configured");
        
        return new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
    }

    public static string GenerateToken(int userId)
    {
        var expiryMinutes = _configuration?.GetValue<int>("Jwt:ExpiryMinutes") ?? 60;

        var claims = new[]
        {
            new Claim("userId", userId.ToString())
        };

        var token = new JwtSecurityToken(
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(expiryMinutes),
            signingCredentials: new SigningCredentials(
                GetKey(), SecurityAlgorithms.HmacSha256)
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
