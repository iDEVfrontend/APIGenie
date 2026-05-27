import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : undefined;

    response.status(status).json({
      statusCode: status,
      path: request.url,
      method: request.method,
      message: this.messageFor(exceptionResponse),
      timestamp: new Date().toISOString(),
    });
  }

  private messageFor(response: unknown): string | string[] {
    if (!response) return 'Internal server error';
    if (typeof response === 'string') return response;
    if (typeof response === 'object' && 'message' in response) {
      return (response as { message: string | string[] }).message;
    }
    return 'Request failed';
  }
}
