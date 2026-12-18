import type { Metadata } from 'next';
import { Mailroom } from './Mailroom';

export const metadata: Metadata = {
  title: 'My exchanges',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function ExchangePage() {
  return <Mailroom />;
}
