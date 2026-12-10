// Registry of online sources. The real site's adapter gets added here.
import type { OnlineSource } from '../source';
import { demoSource } from './demo';
import { monochrome } from './mysite';

// Search uses the first source. To turn your adapter on, uncomment the import
// above and put `mySite,` at the start of this list.
export const sources: OnlineSource[] = [monochrome, ...(import.meta.env.DEV ? [demoSource] : [])];

export function getSource(id: string): OnlineSource | undefined {
  return sources.find((s) => s.id === id);
}
