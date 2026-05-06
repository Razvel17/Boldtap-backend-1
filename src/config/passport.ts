import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { prisma } from "./db";
import {
  GOOGLE_CALLBACK_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
} from "./env";

export const GOOGLE_AUTH_STRATEGY = "google";
export const isGoogleOAuthConfigured = Boolean(
  GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET,
);

if (isGoogleOAuthConfigured) {
  passport.use(
    GOOGLE_AUTH_STRATEGY,
    new GoogleStrategy(
      {
        clientID: GOOGLE_CLIENT_ID,
        clientSecret: GOOGLE_CLIENT_SECRET,
        callbackURL: GOOGLE_CALLBACK_URL,
      },
      async (
        _accessToken: string,
        _refreshToken: string,
        profile: any,
        done: (error: any, user?: any) => void,
      ) => {
        try {
          const email = profile.emails?.[0]?.value;
          const displayName = profile.displayName;

          if (!email) {
            return done(new Error("Email not provided by Google"), null);
          }

          // Check if user exists
          let user = await prisma.user.findUnique({
            where: { email },
          });

          if (!user) {
            // Create new user from Google profile
            user = await prisma.user.create({
              data: {
                name: displayName || email.split("@")[0],
                email,
                phone: null,
                password: "", // No password for OAuth users
                services: [],
                role: "user",
              },
            });
            console.log(`✅ New user created from Google OAuth: ${email}`);
          } else {
            console.log(`✅ Existing user logged in via Google: ${email}`);
          }

          // Update last login timestamp
          await prisma.user.update({
            where: { id: user.id },
            data: { lastLogin: new Date() },
          });

          return done(null, user);
        } catch (error) {
          console.error("❌ Error in Google OAuth strategy:", error);
          return done(error, null);
        }
      },
    ),
  );
} else {
  console.warn("⚠️  Google OAuth not configured - Gmail login disabled");
}

passport.serializeUser((user: any, done) => {
  done(null, user.id);
});

passport.deserializeUser(async (id: number, done) => {
  try {
    const user = await prisma.user.findUnique({ where: { id } });
    if (!user) {
      return done(new Error("User not found"), null);
    }
    done(null, user);
  } catch (error) {
    done(error, null);
  }
});

export default passport;
