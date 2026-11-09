import { IsUUID } from 'class-validator';

export class ServiceIdParamDto {
  @IsUUID()
  serviceId!: string;
}
