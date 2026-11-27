import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import Script from 'next/script';
import { Toaster } from 'sonner';
import { SessionProvider } from '@/lib/session';
import { t } from '@/lib/i18n';
import './globals.css';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-sans' });

export const metadata: Metadata = {
  title: 'TIRH eClinic',
  description: 'The Institute of Real Homoeopathy eClinic',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable} suppressHydrationWarning>
      <body className="font-sans">
        <Script id="eclinic-theme" strategy="beforeInteractive">
          {`try{if(localStorage.getItem('eclinic-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`}
        </Script>
        <a className="skip-link" href="#main">
          {t('common.skip')}
        </a>
        <SessionProvider>{children}</SessionProvider>
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
