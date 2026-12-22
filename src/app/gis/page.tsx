import Header from '@/components/Header';
import GisAccessGate from '@/components/map/GisAccessGate';
import MapPageClient from '@/components/map/MapPageClient';

export default function MapPage() {
  return (
    <>
      <Header />
      <main>
        <GisAccessGate>
          <MapPageClient />
        </GisAccessGate>
      </main>
    </>
  );
}
