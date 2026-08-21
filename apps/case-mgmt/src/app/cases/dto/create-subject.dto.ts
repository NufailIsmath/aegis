import { IsOptional, IsString } from 'class-validator';

export class CreateSubjectDto {
  @IsString()
  chainId!: string;

  @IsString()
  address!: string;

  @IsOptional()
  @IsString()
  label?: string;
}
