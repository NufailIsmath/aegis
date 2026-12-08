import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ChatTurnDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  content!: string;
}

export class AskAnalystDto {
  /** Full conversation so far, oldest first, ending with the new question -
   * the analyst is stateless, the client owns the thread. */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ChatTurnDto)
  messages!: ChatTurnDto[];

  @IsOptional()
  @IsBoolean()
  webResearch?: boolean;
}

export class AssessPatternsDto {
  @IsOptional()
  @IsBoolean()
  webResearch?: boolean;
}
