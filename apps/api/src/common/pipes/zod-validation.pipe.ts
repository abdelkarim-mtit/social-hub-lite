import { BadRequestException, type PipeTransform } from "@nestjs/common";
import type { ZodSchema } from "@shl/validation";

// Validates an input against a Zod schema and returns the parsed value.
// On failure, throws the structured VALIDATION_ERROR shape.
export class ZodValidationPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodSchema<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Invalid input",
        details: result.error.flatten(),
      });
    }
    return result.data;
  }
}
