import { lazy, Suspense, useLayoutEffect } from "react";
import BookOpeningLoader from "./components/common/BookOpeningLoader";
import { useAuth } from "./contexts/auth";
import Auth, { FirebaseSetup } from "./pages/Auth";
import {
  applyThemePreference,
  readThemePreference,
} from "./lib/themePreference";

const LedgerBootstrap = lazy(() => import("./components/app/LedgerBootstrap"));

export default function App() {
  const { user, loading, configured } = useAuth();

  useLayoutEffect(() => {
    applyThemePreference(user?.uid, readThemePreference(user?.uid));
  }, [user?.uid]);

  if (!configured) return <FirebaseSetup />;
  if (loading) return <BookOpeningLoader />;
  if (!user) return <Auth />;

  return (
    <Suspense fallback={<BookOpeningLoader />}>
      <LedgerBootstrap />
    </Suspense>
  );
}
