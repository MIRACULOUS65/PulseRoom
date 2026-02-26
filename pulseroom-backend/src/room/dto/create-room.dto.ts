import { IsString, Matches } from 'class-validator';

export class CreateRoomDto {
  @IsString()
  @Matches(
    /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?.*v=|shorts\/|embed\/)|youtu\.be\/)[\w-]{11}/,
    { message: 'Must be a valid YouTube URL (youtube.com or youtu.be)' }
  )
  youtubeUrl: string;
}
