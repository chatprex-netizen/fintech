export type InboxTab = "abiertas" | "mias" | "sin_asignar" | "pendientes" | "cerradas";

export type UserOption = {
  id: string;
  name: string;
  role?: string;
};

export type TemplateItem = {
  id: string;
  name: string;
  language: string;
  category: string;
  body: string;
  variables: string;
  status: string;
};

export type ConversationListItem = {
  id: string;
  phone: string;
  channel: string;
  externalId: string | null;
  name: string | null;
  status: string;
  unread: number;
  lastMessageAt: string | null;
  lastInboundAt: string | null;
  lastPreview: string | null;
  botPaused: boolean;
  leadId: string | null;
  clientId: string | null;
  assigneeId: string | null;
  assignee: { id: string; name: string } | null;
  lead: { id: string; code: string; firstName: string; lastName: string; stage: string } | null;
  client: { id: string; code: string; firstName: string; lastName: string } | null;
};

export type MessageItem = {
  id: string;
  conversationId: string;
  direction: string;
  type: string;
  body: string;
  templateName: string | null;
  mediaUrl: string | null;
  status: string;
  waMessageId: string | null;
  error: string | null;
  userId: string | null;
  user?: { id: string; name: string } | null;
  automationId: string | null;
  createdAt: string;
};

export type ConversationDetail = ConversationListItem & {
  lead: {
    id: string;
    code: string;
    firstName: string;
    lastName: string;
    dni: string;
    phone: string;
    stage: string;
    score: number | null;
    amount: number;
    installments: number;
  } | null;
  client: {
    id: string;
    code: string;
    firstName: string;
    lastName: string;
    dni: string;
    phone: string;
    riskLevel: string;
    status: string;
  } | null;
  clientSummary: {
    outstandingBalance: number;
    daysPastDue: number;
    nextDueDate: string | null;
    activeLoanId: string | null;
    activeLoanCode: string | null;
    activeLoanStatus: string | null;
  } | null;
};
