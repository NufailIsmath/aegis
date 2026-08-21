import { ArrayMinSize, IsArray, IsIn, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

const TYPOLOGIES = [
  'rug-pull',
  'phishing-drainer',
  'ponzi',
  'pig-butchering',
  'ransomware',
  'sanctions-evasion',
  'mixer-laundering',
  'other',
] as const;

export class CreateFlagDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  addresses!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  chainIds!: string[];

  @IsIn(TYPOLOGIES)
  typology!: (typeof TYPOLOGIES)[number];

  @IsNumber()
  @Min(0)
  @Max(1)
  confidence!: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidenceRefs?: string[];
}
