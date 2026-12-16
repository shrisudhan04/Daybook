import { SignInForm } from '../components/sync/SignInForm';

/** Shown instead of the app until someone signs in. Their data then comes down from their account. */
export default function SignIn() {
  return (
    <main className="sign-in">
      <section className="sign-in__card" aria-labelledby="sign-in-title">
        <img className="sign-in__logo" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width="48" height="48" />
        <h1 id="sign-in-title" className="sign-in__title">
          Onedesk
        </h1>
        <p className="sign-in__lead">Sign in to see your tasks, notes, meetings and tables on every device.</p>
        <SignInForm autoFocus />
        <p className="hint sign-in__note">Use the same email on your phone and computer. A new email makes a new account.</p>
      </section>
    </main>
  );
}
