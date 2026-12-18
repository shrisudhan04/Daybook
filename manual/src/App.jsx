import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import Home from './pages/Home';

const GettingStarted = lazy(() => import('./pages/GettingStarted'));
const ModulePage = lazy(() => import('./pages/ModulePage'));
const FeatureDocumentation = lazy(() => import('./pages/FeatureDocumentation'));
const VideoTutorials = lazy(() => import('./pages/VideoTutorials'));
const VideoPage = lazy(() => import('./pages/VideoPage'));
const Gallery = lazy(() => import('./pages/Gallery'));
const DownloadCenter = lazy(() => import('./pages/DownloadCenter'));
const FAQ = lazy(() => import('./pages/FAQ'));
const Troubleshooting = lazy(() => import('./pages/Troubleshooting'));
const Support = lazy(() => import('./pages/Support'));
const Shortcuts = lazy(() => import('./pages/Shortcuts'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const AllFeatures = lazy(() => import('./pages/AllFeatures'));
const PrintManual = lazy(() => import('./pages/PrintManual'));
const NotFound = lazy(() => import('./pages/NotFound'));

const Loading = () => <p className="empty" role="status">Opening the page…</p>;

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="print/:kind/:id?" element={<PrintManual />} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="getting-started" element={<GettingStarted />} />
          <Route path="getting-started/:id" element={<GettingStarted />} />
          <Route path="features" element={<AllFeatures />} />
          <Route path="features/:module" element={<ModulePage />} />
          <Route path="features/:module/:feature" element={<FeatureDocumentation />} />
          <Route path="videos" element={<VideoTutorials />} />
          <Route path="videos/:id" element={<VideoPage />} />
          <Route path="gallery" element={<Gallery />} />
          <Route path="downloads" element={<DownloadCenter />} />
          <Route path="faq" element={<FAQ />} />
          <Route path="troubleshooting" element={<Troubleshooting />} />
          <Route path="support" element={<Support />} />
          <Route path="shortcuts" element={<Shortcuts />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
