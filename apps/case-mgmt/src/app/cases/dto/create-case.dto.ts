import { IsOptional, IsString } from 'class-validator';

export class CreateCaseDto {
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;
}
