import { IsUrl, IsString, Matches } from 'class-validator';

export class CreateRoomDto {
  @IsString()
  @Matches(/^(https?:\/\/)?(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[\w-]{11}/, {
    message: 'Must be a valid YouTube URL',
  })
  youtubeUrl: string;
}
