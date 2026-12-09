using System;

namespace StudentLedger.Application.Errors;

public class App_Exception : Exception
{
    public int status_code { get; }
    public string error_code { get; }

    public App_Exception(int status_code, string error_code, string message) : base(message)
    {
        this.status_code = status_code;
        this.error_code = error_code;
    }

    public static App_Exception bad_request(string error_code, string message)
    {
        return new App_Exception(400, error_code, message);
    }

    public static App_Exception not_found(string error_code, string message)
    {
        return new App_Exception(404, error_code, message);
    }

    public static App_Exception conflict(string error_code, string message)
    {
        return new App_Exception(409, error_code, message);
    }

    public static App_Exception unprocessable(string error_code, string message)
    {
        return new App_Exception(422, error_code, message);
    }
}
