import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { NotificationProvider } from '@/contexts/NotificationContext';
import { EconomyProvider, GlobalEffectsOverlay } from '@/contexts/EconomyContext';
import { AudioProvider } from '@/contexts/AudioContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { Layout } from '@/components/Layout';
import { ScrollToTop } from '@/components/ScrollToTop';
import { LoadingSpinner } from '@/components/EmptyState';
import { OnboardingTour } from '@/components/OnboardingTour';
import { HandbookCornerWidget } from '@/components/HandbookCornerWidget';
import { LandingPage } from '@/pages/LandingPage';
import { AboutPage } from '@/pages/AboutPage';
import { TermsPage } from '@/pages/TermsPage';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { GuidePage } from '@/pages/GuidePage';
import { SettingsPage } from '@/pages/SettingsPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { JoinExamPage } from '@/pages/JoinExamPage';
import { ExamRoomPage } from '@/pages/ExamRoomPage';
import { LearnPage } from '@/pages/LearnPage';
import { LearningPathPage } from '@/pages/LearningPathPage';
import { StudentDashboardPage } from '@/pages/StudentDashboardPage';
import { TeacherDashboardPage } from '@/pages/TeacherDashboardPage';
import { ExamCreatorPage } from '@/pages/ExamCreatorPage';
import { ExamAnalyticsPage } from '@/pages/ExamAnalyticsPage';
import { AdminDashboardPage } from '@/pages/AdminDashboardPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { QuestionBankPage } from '@/pages/QuestionBankPage';
import { MistakeNotebookPage } from '@/pages/MistakeNotebookPage';
import { ClassroomPage } from '@/pages/ClassroomPage';
import { InboxPage } from '@/pages/InboxPage';
import { ChatPage } from '@/pages/ChatPage';
import { QuestsPage } from '@/pages/QuestsPage';
import { PublicProfilePage } from '@/pages/PublicProfilePage';
import { PublicResourcePage } from '@/pages/PublicResourcePage';

const LazyInteractiveLessonStudio = lazy(() =>
  import('@/components/InteractiveLessonStudio').then((m) => ({ default: m.InteractiveLessonStudio }))
);

const LazyShopPage = lazy(() =>
  import('@/pages/ShopPage').then((m) => ({ default: m.ShopPage }))
);

const AUTH_HIDDEN_HANDBOOK_PATHS = new Set(['/login', '/register', '/forgot-password']);

function ConditionalHandbookWidget() {
  const { pathname } = useLocation();
  if (AUTH_HIDDEN_HANDBOOK_PATHS.has(pathname)) {
    return null;
  }
  return <HandbookCornerWidget hideFloatingTrigger />;
}

function StandaloneLessonStudioRoute() {
  return (
    <Layout>
      <ErrorBoundary compact fallbackTitle="Không thể tải trình soạn bài giảng tương tác">
        <Suspense fallback={<LoadingSpinner label="Đang mở trình soạn bài giảng..." />}>
          <LazyInteractiveLessonStudio />
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <NotificationProvider>
              <EconomyProvider>
                <AudioProvider>
                  <BrowserRouter>
                  <ScrollToTop />
                  <Routes>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/about" element={<AboutPage />} />
                  <Route path="/terms" element={<TermsPage />} />
                  <Route path="/privacy" element={<PrivacyPage />} />
                  <Route path="/guide" element={<GuidePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route
                    path="/shop"
                    element={
                      <Suspense fallback={<LoadingSpinner label="Đang mở Cửa hàng MetaLearn Coin..." />}>
                        <LazyShopPage />
                      </Suspense>
                    }
                  />

                {/* Auth (Real Email OTP) */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />

                {/* Public Community Resources (Banks, Matrices, Shared Mistake Decks) */}
                <Route path="/public/banks/:slug" element={<PublicResourcePage kind="bank" />} />
                <Route path="/public/matrices/:slug" element={<PublicResourcePage kind="matrix" />} />
                <Route path="/public/mistakes/:slug" element={<PublicResourcePage kind="mistake" />} />
                <Route path="/public/mistake-decks/:slug" element={<PublicResourcePage kind="mistake" />} />

                {/* Public / Guest-Friendly Learning, Library & Exam Join */}
                <Route path="/library" element={<LibraryPage />} />
                <Route path="/learn" element={<LearnPage />} />
                <Route path="/learn/:pathId" element={<LearningPathPage />} />
                <Route path="/join" element={<JoinExamPage />} />
                <Route path="/exam/:shareCode" element={<ExamRoomPage />} />

                {/* Authenticated Student / Common Dashboard */}
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute>
                      <StudentDashboardPage />
                    </ProtectedRoute>
                  }
                />

                {/* Classroom, Lesson Studio, Question Banks, Mistakes & Exams */}
                <Route
                  path="/classes"
                  element={
                    <ProtectedRoute>
                      <ClassroomPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/classes/:classId"
                  element={
                    <ProtectedRoute>
                      <ClassroomPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/lessons/studio"
                  element={
                    <ProtectedRoute>
                      <StandaloneLessonStudioRoute />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/banks"
                  element={
                    <ProtectedRoute>
                      <QuestionBankPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/mistakes"
                  element={
                    <ProtectedRoute>
                      <MistakeNotebookPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/inbox"
                  element={
                    <ProtectedRoute>
                      <InboxPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/chat"
                  element={
                    <ProtectedRoute>
                      <ChatPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/quests"
                  element={
                    <ProtectedRoute>
                      <QuestsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute>
                      <PublicProfilePage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/profile/:userId" element={<PublicProfilePage />} />
                <Route
                  path="/teacher"
                  element={
                    <ProtectedRoute roles={['TEACHER', 'ADMIN']}>
                      <TeacherDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/exams/new"
                  element={
                    <ProtectedRoute>
                      <ExamCreatorPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/exams/:id/edit"
                  element={
                    <ProtectedRoute>
                      <ExamCreatorPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/exams/:id/analytics"
                  element={
                    <ProtectedRoute>
                      <ExamAnalyticsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Admin Only */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute roles={['ADMIN']}>
                      <AdminDashboardPage />
                    </ProtectedRoute>
                  }
                />

                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
                  <GlobalEffectsOverlay />
                  <OnboardingTour />
                  <ConditionalHandbookWidget />
                </BrowserRouter>
                </AudioProvider>
              </EconomyProvider>
            </NotificationProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
