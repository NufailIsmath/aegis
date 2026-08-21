import './global.css';
import { AuthProvider } from '../lib/auth-context';

export const metadata = {
  title: 'Aegis Investigation Workspace',
  description: 'Blockchain forensics & intelligence platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
