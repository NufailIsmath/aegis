import { ArrayMinSize, IsArray, IsInt, IsString, Max, Min } from 'class-validator';

export class TraceDto {
  @IsString()
  chainId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  seedAddresses!: string[];

  @IsInt()
  @Min(1)
  @Max(10)
  maxHops!: number;

  @IsString()
  investigationId!: string;
}
