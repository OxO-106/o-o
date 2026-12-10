// Registry of online sources. The real site's adapter gets added here.
import type { OnlineSource } from '../source';
import { demoSource } from './demo';

export const sources: OnlineSource[] = [...(import.meta.env.DEV ? [demoSource] : [])];

export function getSource(id: string): OnlineSource | undefined {
  return sources.find((s) => s.id === id);
}
