import {createRoot} from 'react-dom/client'
import {invoke} from '@tauri-apps/api/core'
const root = createRoot(document.getElementById('root')!)
invoke<number>('file_limit').then(bytes=>root.render(<main>StratiGraph · Open a Rust project · {bytes/1048576} MiB file limit</main>))
