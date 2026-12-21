// Accounts players can sign in with. Signing in is never needed to play: it only lets someone be the
// same player (ratings, recent games, tournaments) on another device or after clearing this browser.
// Each entry is an OpenID provider the hub opens in a pop-up (signin.html catches the answer), with no
// script of the provider's on our pages. The matchmaker checks the token it gives (PROVIDERS in
// relay/matchmaker-server.cjs, which needs the same client id: relay/deploy-matchmaker.sh reads it here).
// An entry without a clientId doesn't show. Nothing here imports anything, so the deploy script can load it.
//   name: shown on the button
//   clientId: the hub's id at the provider, which lets it redirect back to signin.html
//   auth: the provider's sign-in page; scope "openid" alone, so it tells us only an id, no email or name
export const SIGN_INS = {
  google: { name: "Google", clientId: "598167129444-eqci4luttq53p28tc359mca97faq68cj.apps.googleusercontent.com", auth: "https://accounts.google.com/o/oauth2/v2/auth" },
};
export const signInsOn = () => Object.entries(SIGN_INS).filter(([, a]) => a.clientId);
