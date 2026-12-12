import type { Queue } from 'bullmq';
import { EMAIL_JOB_NAMES, EMAIL_JOB_OPTIONS } from './email.constants.js';
import { EmailProducer } from './email.producer.js';

describe('EmailProducer', () => {
  let producer: EmailProducer;
  const queue = { add: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    queue.add.mockResolvedValue({});
    producer = new EmailProducer(queue as unknown as Queue);
  });

  it('enqueues a verification email with retry options', async () => {
    const data = {
      email: 'jane@example.com',
      name: 'Jane',
      token: 'verify-token',
    };

    await producer.enqueueVerificationEmail(data);

    expect(queue.add).toHaveBeenCalledWith(
      EMAIL_JOB_NAMES.VERIFICATION,
      data,
      EMAIL_JOB_OPTIONS,
    );
    expect(EMAIL_JOB_OPTIONS.attempts).toBe(5);
    expect(EMAIL_JOB_OPTIONS.backoff).toEqual({
      type: 'exponential',
      delay: 2_000,
    });
  });

  it('enqueues a password reset email', async () => {
    const data = {
      email: 'jane@example.com',
      name: 'Jane',
      token: 'reset-token',
    };

    await producer.enqueuePasswordResetEmail(data);

    expect(queue.add).toHaveBeenCalledWith(
      EMAIL_JOB_NAMES.PASSWORD_RESET,
      data,
      EMAIL_JOB_OPTIONS,
    );
  });
});
