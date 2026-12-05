import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../core/config/configuration.js';
import { PrismaService } from '../../core/prisma/prisma.service.js';
import { GetPredictionDto } from './dto/get-prediction.dto.js';

type PredictionApiResponse = {
  predictedWaitTime?: number;
  predicted_wait_time?: number;
  estimatedWaitRawMinutes?: number;
  estimated_wait_raw_minutes?: number;
  predictedPeopleInLine?: number;
  predicted_people_in_line?: number;
  crowd?: number;
};

@Injectable()
export class MlPredictionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

  async processQueuePrediction(orgId: string, data: GetPredictionDto) {
    const url = this.config.get('mlEngineURL', { infer: true });
    if (!url) {
      return { error: 'Missing Environment Variable: ML_ENGINE_URL' };
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timestamp: data.timestamp.slice(0, 19).replace('T', ' '),
          facility_model: data.facilityModel,
          facility_name: data.facilityName,
          booking_source: data.bookingSource,
          phone_number: data.phoneNumber,
        }),
      });

      if (!response.ok) {
        return { error: 'Error getting predictions' };
      }

      const prediction = (await response.json()) as PredictionApiResponse;
      const predictedWaitTime =
        prediction.predictedWaitTime ??
        prediction.predicted_wait_time ??
        prediction.estimatedWaitRawMinutes ??
        prediction.estimated_wait_raw_minutes;
      const predictedPeopleInLine =
        prediction.predictedPeopleInLine ??
        prediction.predicted_people_in_line ??
        prediction.crowd;

      if (
        typeof predictedWaitTime !== 'number' ||
        typeof predictedPeopleInLine !== 'number'
      ) {
        return { error: 'Error getting predictions' };
      }

      const booking = await this.prisma.liveQueueBooking.create({
        data: {
          scanTimestamp: new Date(data.timestamp),
          facilityModel: data.facilityModel,
          facilityName: data.facilityName,
          predictedWaitTime,
          bookingSource: data.bookingSource,
          orgId,
        },
      });

      return {
        ticketNumber: booking.id,
        predictedPeopleInLine,
        estimatedWaitRawMinutes: predictedWaitTime,
      };
    } catch (error) {
      return {
        error:
          error instanceof Error
            ? error.name === 'TimeoutError' || error.name === 'AbortError'
              ? 'Service Timeout'
              : error.name
            : 'Unknown prediction error',
      };
    }
  }
}
