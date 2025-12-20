namespace TaskTracker.API.DTOs;

public record SignupDto(string? Email, string? Phone, string Password);
public record LoginDto(string Identifier, string Password);
