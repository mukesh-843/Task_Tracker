-- TaskTracker database bootstrap for SQL Server Express
-- Run in SQL Server Management Studio or sqlcmd on localhost\SQLEXPRESS

IF DB_ID('TaskTrackerDB') IS NULL
BEGIN
    PRINT 'Creating database TaskTrackerDB';
    CREATE DATABASE TaskTrackerDB;
END
GO

USE TaskTrackerDB;
GO

-- Users table
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[Users]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[Users]
    (
        [Id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        [Email] NVARCHAR(255) NOT NULL UNIQUE,
        [PasswordHash] NVARCHAR(255) NOT NULL,
        [CreatedAt] DATETIME2 NOT NULL CONSTRAINT DF_Users_CreatedAt DEFAULT (GETDATE())
    );
    PRINT 'Users table created';
END
ELSE
BEGIN
    PRINT 'Users table already exists';
END
GO

-- Tasks table
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[Tasks]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[Tasks]
    (
        [Id] INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        [Title] NVARCHAR(500) NOT NULL,
        [IsCompleted] BIT NOT NULL CONSTRAINT DF_Tasks_IsCompleted DEFAULT (0),
        [Priority] NVARCHAR(50) NULL,
        [Category] NVARCHAR(100) NULL,
        [DueDate] DATETIME2 NULL,
        [CompletedAt] DATETIME2 NULL,
        [Notes] NVARCHAR(MAX) NULL,
        [RecurrencePattern] NVARCHAR(50) NULL,
        [NextRecurrence] DATETIME2 NULL,
        [CreatedAt] DATETIME2 NOT NULL CONSTRAINT DF_Tasks_CreatedAt DEFAULT (GETDATE()),
        [UserId] INT NOT NULL,
        CONSTRAINT FK_Tasks_Users FOREIGN KEY ([UserId]) REFERENCES [dbo].[Users]([Id]) ON DELETE CASCADE
    );
    PRINT 'Tasks table created';
END
ELSE
BEGIN
    PRINT 'Tasks table already exists';
END
GO

-- Ensure Recurrence columns exist for existing databases
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE Name = N'RecurrencePattern' AND Object_ID = Object_ID(N'Tasks')
)
BEGIN
    ALTER TABLE Tasks ADD RecurrencePattern NVARCHAR(50) NULL;
END
GO

IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE Name = N'NextRecurrence' AND Object_ID = Object_ID(N'Tasks')
)
BEGIN
    ALTER TABLE Tasks ADD NextRecurrence DATETIME2 NULL;
END
GO

PRINT 'TaskTrackerDB ready.'
