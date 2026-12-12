export interface VerificationEmailJobData {
  email: string;
  name: string;
  token: string;
}

export interface PasswordResetEmailJobData {
  email: string;
  name: string;
  token: string;
}

export interface EmailContent {
  subject: string;
  htmlContent: string;
}
