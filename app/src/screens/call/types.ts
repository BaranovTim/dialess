import type { Bundle } from '../../lib/api';
import type { CallAudio } from '../../lib/callAudio';
export interface ViewProps { b: Bundle; reload: () => Promise<void>; setB: (b: Bundle) => void; audio?: CallAudio; editOnly?: boolean }
