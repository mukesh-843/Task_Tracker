-- Migration Script for Recurring Tasks
-- Add RecurrencePattern and NextRecurrence columns to Tasks table

USE TaskTrackerDB;
GO

-- Add RecurrencePattern column (stores: daily, weekly, monthly, none, or null)
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE Name = N'RecurrencePattern' AND Object_ID = Object_ID(N'Tasks')
)
BEGIN
    ALTER TABLE Tasks
    ADD RecurrencePattern NVARCHAR(50) NULL;
    PRINT 'Column RecurrencePattern added successfully';
END
ELSE
BEGIN
    PRINT 'Column RecurrencePattern already exists';
END
GO

-- Add NextRecurrence column (stores the next due date for recurring tasks)
IF NOT EXISTS (
    SELECT * FROM sys.columns 
    WHERE Name = N'NextRecurrence' AND Object_ID = Object_ID(N'Tasks')
)
BEGIN
    ALTER TABLE Tasks
    ADD NextRecurrence DATETIME2 NULL;
    PRINT 'Column NextRecurrence added successfully';
END
ELSE
BEGIN
    PRINT 'Column NextRecurrence already exists';
END
GO

PRINT 'Recurring tasks migration completed';
