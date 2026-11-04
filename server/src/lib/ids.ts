import { randomUUID, randomBytes } from 'node:crypto';

export const newId = (prefix: string): string => `${prefix}_${randomBytes(10).toString('hex')}`;
export const uuid = (): string => randomUUID();
