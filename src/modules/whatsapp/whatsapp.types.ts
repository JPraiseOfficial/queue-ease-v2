export type WhatsAppSessionStep =
  | 'main_menu'
  | 'awaiting_org'
  | 'select_org'
  | 'select_service'
  | 'enter_name'
  | 'enter_pending_name'
  | 'confirm';

export type WhatsAppSession = {
  step: WhatsAppSessionStep;
  orgId?: string;
  serviceId?: string;
  name?: string;
  lastMessageId?: string;
};

export type WhatsAppIncomingJobData = {
  from: string;
  messageId: string;
  phoneNumberId: string;
  text: string;
  profileName?: string;
};
