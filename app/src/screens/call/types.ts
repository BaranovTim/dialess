import type { Bundle } from '../../lib/api';
export interface ViewProps { b: Bundle; reload: () => Promise<void>; setB: (b: Bundle) => void }
