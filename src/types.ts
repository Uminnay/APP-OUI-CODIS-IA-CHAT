export type RequestStatus = 'Pendiente' | 'En curso' | 'Finalizado';

export interface PackagingRequest {
  id: string; // Appended from doc.id
  status: RequestStatus;
  summary: string;
  client?: string;
  createdAt: number; // Stored as timestamp
  updatedAt: number; // Stored as timestamp
  userId: string;
}
