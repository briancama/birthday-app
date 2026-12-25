const express = require("express");
// Load local .env for development only (do not attempt in production)
if (process.env.NODE_ENV !== "production") {
  try {
    require("dotenv").config();
  } catch (err) {
    // dotenv may not be installed in some environments; fall back to system env
  }
}
const path = require("path");
const fs = require("fs");
const cookieParser = require("cookie-parser");
const { randomUUID } = require("node:crypto");
const {
  getSupabase,
  createSanitizer,
  jsonForScript,
  requireSignedUser,
  isAdminUser,
} = require("./js/utils/server-utils");
const { revealState, groupsFor, ALLERGEN_LABELS } = require("./js/utils/competition-kit");
const _sanitizer = createSanitizer();
const sanitizeHtml = (str) => _sanitizer.sanitize(str || "");
const app = express();
app.locals.sanitizeHtml = sanitizeHtml;
// Shared challenge state logic for SSR
const { computeChallengeState, getChallengeCardOptions } = require("./js/utils/challenge-state.js");
const { buildMediaSlots } = require("./js/utils/sidebar-media.js");
const { buildAccountAchievements } = require("./js/utils/account-achievements.js");
const port = process.env.PORT || 8000;

// Use EJS for server-rendered pages
app.set("views", path.join(__dirname, "templates"));
app.set("view engine", "ejs");

// Asset folders are served before the session/nav middleware so files never wait on Supabase.
const ASSET_CACHE_MAX_AGE = "1d";
for (const dir of ["css", "js"]) {
  app.use(`/${dir}`, express.static(path.join(__dirname, dir)));
}
for (const dir of ["images", "fonts", "audio", "songs"]) {
  app.use(`/${dir}`, express.static(path.join(__dirname, dir), { maxAge: ASSET_CACHE_MAX_AGE }));
}

app.use(express.json());
// Expose challenge state helper to EJS templates
app.use((req, res, next) => {
  res.locals.computeChallengeState = computeChallengeState;
  res.locals.getChallengeCardOptions = getChallengeCardOptions;
  next();
});
// signed cookies for simple session-style authentication
app.use(cookieParser(process.env.COOKIE_SECRET || "dev-secret"));

// Dev convenience: auto-set a signed `user_id` cookie when running locally
// so developers don't need to call /auth/login to work on UI pages.
// Activated only when NODE_ENV !== 'production'. Optionally override ID with
// query `?devUserId=...` or env `DEV_LOCAL_USER_ID`.
app.use(async (req, res, next) => {
  if (process.env.NODE_ENV !== "production" && !process.env.DEV_DISABLE_AUTOLOGIN) {
    try {
      const signed = req.signedCookies && req.signedCookies.user_id;
      const override = req.query && req.query.devUserId;
      // `?devUserId=guest` signs out and STAYS signed out (sticky via cookie)
      // so Firebase test-number OTP flows can be exercised locally. A real
      // /auth/login or a new ?devUserId=<user> exits guest mode.
      const GUEST_VALUES = new Set(["guest", "none", "off"]);
      if (override && GUEST_VALUES.has(String(override).toLowerCase())) {
        res.clearCookie("user_id");
        res.clearCookie("user_id_dev_readable");
        res.cookie("dev_signed_out", "1", {
          httpOnly: false,
          sameSite: "lax",
          maxAge: 1000 * 60 * 60 * 24 * 7,
        });
        if (req.signedCookies) delete req.signedCookies.user_id;
        return next();
      }
      if (override) res.clearCookie("dev_signed_out");
      if (!signed && !override && req.cookies && req.cookies.dev_signed_out) {
        return next();
      }
      const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      // Re-resolve when: no cookie, explicit switch, or a stale username-valued cookie
      if (!signed || override || !UUID_RE.test(signed)) {
        let devId =
          override ||
          (signed && !UUID_RE.test(signed) ? signed : null) ||
          process.env.DEV_LOCAL_USER_ID ||
          "local-dev-user";
        // API ownership checks compare the cookie to UUIDs, so resolve usernames up front
        if (!UUID_RE.test(devId)) {
          const supabase = getSupabase();
          if (supabase) {
            const { data: byName } = await supabase
              .from("users")
              .select("id")
              .eq("username", devId)
              .maybeSingle();
            if (byName) devId = byName.id;
          }
        }
        if (devId && devId !== signed) {
          res.cookie("user_id", devId, {
            signed: true,
            httpOnly: true,
            secure: false,
            sameSite: "lax",
            maxAge: 1000 * 60 * 60 * 24 * 7,
          });
          // Also set a readable cookie for UI debugging if desired
          res.cookie("user_id_dev_readable", devId, {
            signed: false,
            httpOnly: false,
            secure: false,
            sameSite: "lax",
            maxAge: 1000 * 60 * 60 * 24 * 7,
          });
          // Make the new identity visible to downstream middleware on this same request
          req.signedCookies.user_id = devId;
        }
      }
    } catch (e) {
      // ignore cookie errors in dev
      console.warn("dev auto-login middleware error:", e && e.message);
    }
  }
  next();
});

// Only page renders read navData; API calls and non-HTML files skip the lookups.
function wantsNavData(req) {
  if (/^\/(api|auth|notifications|competitions)(\/|$)/.test(req.path)) return false;
  const ext = path.extname(req.path);
  return !ext || ext === ".html";
}

// Establish visitor identity on page load, before any simultaneous vote clicks.
app.use((req, res, next) => {
  if (
    req.method === "GET" &&
    wantsNavData(req) &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      String(req.signedCookies?.site_vote_visitor || "")
    )
  ) {
    res.cookie("site_vote_visitor", randomUUID(), {
      signed: true,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 365 * 24 * 60 * 60 * 1000,
    });
  }
  next();
});

// Server middleware: populate nav data for server-rendered navigation partials
app.use(async (req, res, next) => {
  try {
    const supabase = getSupabase();
    res.locals.navData = { isAuthenticated: false };

    if (!supabase || !wantsNavData(req)) return next();

    const signed = req.signedCookies && req.signedCookies.user_id;
    if (!signed) return next();

    // Try to resolve the signed cookie value to a users row. The cookie may
    // already be a UUID or a development shortcut like 'local-dev-user'. Try
    // id first (only if value looks like a UUID), then username.
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(signed);

    const unreadWindowDays = 7;
    const unreadCutoffIso = new Date(
      Date.now() - unreadWindowDays * 24 * 60 * 60 * 1000
    ).toISOString();
    const navLookups = (userId) =>
      Promise.allSettled([
        supabase.from("push_subscriptions").select("id").eq("user_id", userId).limit(1),
        supabase
          .from("app_settings")
          .select("setting_value")
          .eq("setting_key", "event_started")
          .maybeSingle(),
        supabase
          .from("app_settings")
          .select("setting_value")
          .eq("setting_key", "challenges_enabled")
          .maybeSingle(),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("read", false)
          .gte("created_at", unreadCutoffIso),
        supabase.rpc("get_wallet_for", { p_player: userId }),
      ]);
    // A UUID cookie is almost always the user's id, so start the nav lookups alongside the user lookup
    let lookups = isUuid ? navLookups(signed) : null;

    let { data: user, error: userErr } = isUuid
      ? await supabase
          .from("users")
          .select("id, username, display_name, user_type, headshot")
          .eq("id", signed)
          .maybeSingle()
      : { data: null, error: null };

    if ((!user || userErr) && signed) {
      const { data: byName } = await supabase
        .from("users")
        .select("id, username, display_name, user_type, headshot")
        .eq("username", signed)
        .maybeSingle();
      if (byName) user = byName;
    }

    if (!user) return next();
    if (!lookups || user.id !== signed) lookups = navLookups(user.id);

    const [pushResult, eventFlagResult, challengesFlagResult, unreadResult, walletResult] =
      await lookups;

    const hasPush = !!(
      pushResult.status === "fulfilled" &&
      !pushResult.value.error &&
      pushResult.value.data &&
      pushResult.value.data.length
    );

    const eventStarted = !!(
      eventFlagResult.status === "fulfilled" &&
      !eventFlagResult.value.error &&
      eventFlagResult.value.data &&
      eventFlagResult.value.data.setting_value &&
      eventFlagResult.value.data.setting_value.enabled === true
    );

    const challengesEnabled = !(
      challengesFlagResult.status === "fulfilled" &&
      !challengesFlagResult.value.error &&
      challengesFlagResult.value.data &&
      challengesFlagResult.value.data.setting_value &&
      challengesFlagResult.value.data.setting_value.enabled === false
    );

    const unreadNotificationCount =
      unreadResult.status === "fulfilled" && !unreadResult.value.error
        ? unreadResult.value.count || 0
        : 0;

    // Wallet button is hidden if the balance can't be read (e.g. wallet SQL not applied yet)
    const chipBalance =
      walletResult.status === "fulfilled" && !walletResult.value.error
        ? Number(walletResult.value.data) || 0
        : null;

    // Simple admin check: username matches known admins (keep existing client-side conventions)
    const isAdmin = !!(user && (user.username === "brianc" || user.username === "admin"));

    res.locals.navData = {
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        headshot: user.headshot,
        user_type: user.user_type,
        isAdmin,
      },
      isAuthenticated: true,
      hasPushSubscription: hasPush,
      unreadNotificationCount,
      chipBalance,
      eventStarted,
      challengesEnabled,
    };
    // Precompute a sanitized JSON blob for navData to safely embed in templates
    try {
      res.locals.navDataJson = jsonForScript(res.locals.navData || {});
    } catch (e) {
      res.locals.navDataJson = "{}";
    }
  } catch (err) {
    // fallback: leave navData minimal
    res.locals.navData = { isAuthenticated: false };
  }
  return next();
});

// Middleware to serve .html files for extensionless URLs (keep for static fallback)
// Only apply for top-level GET page requests (avoid rewriting API routes like /auth, /api, /users)
app.use((req, res, next) => {
  const isGet = req.method === "GET";
  const isRoot = req.path === "/";
  const hasExtension = req.path.includes(".");
  const isApiLike =
    req.path.startsWith("/api") ||
    req.path.startsWith("/auth") ||
    req.path.startsWith("/users") ||
    req.path.startsWith("/notifications");

  // Only rewrite single-segment paths (e.g. /dashboard → /dashboard.html)
  // Do NOT rewrite deep paths like /recipes/tasty-garbage — those are dynamic routes
  const isSingleSegment = !req.path.slice(1).includes("/");
  if (isGet && !hasExtension && !isRoot && !isApiLike && isSingleSegment) {
    // .html must go on the path, not after the query string
    const qIndex = req.url.indexOf("?");
    req.url =
      qIndex === -1
        ? req.url + ".html"
        : req.url.slice(0, qIndex) + ".html" + req.url.slice(qIndex);
  }
  next();
});

// Backward-compatible aliases for the singular recipe paths.
// Canonical routes use /recipes, so redirect old/bookmarked links there.
app.get(["/recipe", "/recipe.html"], (req, res) => {
  return res.redirect("/recipes");
});

app.get(["/recipe/all", "/recipe/all.html"], (req, res) => {
  return res.redirect("/recipes/all");
});

// GET / — Brispace homepage
app.get("/", async (req, res) => {
  try {
    const supabase = getSupabase();
    let latestUsers = [];
    // Fetch latest 4 users with headshots from public profiles only
    const { data: users, error: usersError } = await supabase
      .from("user_profile_view")
      .select("user_id, username, display_name, headshot, is_published, created_at")
      .eq("is_published", true)
      .not("headshot", "is", null)
      .order("created_at", { ascending: false })
      .limit(12); // fetch more in case some have missing headshots
    if (usersError) {
      console.warn("Homepage latestUsers query failed:", usersError.message || usersError);
    }
    if (Array.isArray(users)) {
      latestUsers = users
        .filter((u) => u.headshot)
        .slice(0, 4)
        .map((u) => ({
          id: u.user_id,
          username: u.username,
          display_name: u.display_name,
          headshot: u.headshot,
        }));
    }
    // Get current user if authenticated
    const currentUser =
      res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
    const isSignedIn = !!currentUser;
    const mediaState = buildMediaSlots({
      req,
      isSignedIn,
      slotPlan: [
        { key: "mainPromo", area: "main", count: 1, includeTypes: ["ad"] },
        { key: "sidebar", area: "sidebar", count: 2, includeTypes: ["ad"] },
      ],
    });
    return res.render("brispace", {
      latestUsers,
      currentUser,
      adSlots: mediaState.slots,
      adCatalogKeys: mediaState.adKeys,
      sidebarTest: mediaState.test,
      hasGifStepper: mediaState.anyGifStepper,
      isSignedIn,
    });
  } catch (err) {
    const mediaState = buildMediaSlots({
      req,
      isSignedIn: false,
      slotPlan: [
        { key: "mainPromo", area: "main", count: 1, includeTypes: ["ad"] },
        { key: "sidebar", area: "sidebar", count: 2, includeTypes: ["ad"] },
      ],
    });
    return res.render("brispace", {
      latestUsers: [],
      currentUser: null,
      adSlots: mediaState.slots,
      adCatalogKeys: mediaState.adKeys,
      sidebarTest: mediaState.test,
      hasGifStepper: mediaState.anyGifStepper,
      isSignedIn: false,
    });
  }
});

// Friends: server-rendered page listing all users
app.get(["/friends", "/friends.html"], async (req, res) => {
  try {
    const supabase = getSupabase();
    const { data: users, error } = await supabase
      .from("user_profile_view")
      .select("user_id, username, display_name, headshot, created_at")
      .eq("is_published", true)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const allUsers = Array.isArray(users)
      ? users.map((u) => ({
          id: u.user_id,
          username: u.username,
          display_name: u.display_name,
          headshot: u.headshot,
          created_at: u.created_at,
        }))
      : [];
    const currentUser =
      res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
    const isSignedIn = !!currentUser;
    const mediaState = buildMediaSlots({
      req,
      isSignedIn,
      slotPlan: [{ key: "sidebar", area: "sidebar", count: 2, includeTypes: ["ad"] }],
    });
    return res.render("friends", {
      allUsers,
      currentUser,
      adSlots: mediaState.slots,
      adCatalogKeys: mediaState.adKeys,
      sidebarTest: mediaState.test,
      hasGifStepper: mediaState.anyGifStepper,
      isSignedIn,
    });
  } catch (err) {
    console.warn("Friends page query failed:", err && err.message ? err.message : err);
    const currentUser =
      res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
    const isSignedIn = !!currentUser;
    const mediaState = buildMediaSlots({
      req,
      isSignedIn,
      slotPlan: [{ key: "sidebar", area: "sidebar", count: 2, includeTypes: ["ad"] }],
    });
    return res.render("friends", {
      allUsers: [],
      currentUser,
      adSlots: mediaState.slots,
      adCatalogKeys: mediaState.adKeys,
      sidebarTest: mediaState.test,
      hasGifStepper: mediaState.anyGifStepper,
      isSignedIn,
    });
  }
});

// Account Center: server-rendered notifications and achievements hub
app.get(["/account", "/account.html"], async (req, res) => {
  const currentUser =
    res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;

  if (!currentUser) {
    return res.redirect("/");
  }

  res.set("Cache-Control", "private, no-store");
  try {
    const achievements = await buildAccountAchievements(getSupabase(), currentUser.id);
    return res.render("account", {
      currentUser,
      achievementsJson: jsonForScript(achievements),
    });
  } catch (err) {
    console.error("Account: failed to load achievements", err);
    return res.status(500).send("Could not load Account Center. Please try again.");
  }
});

app.get("/api/account/achievements", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const userId = requireSignedUser(req);
  if (!userId) return res.status(401).json({ error: "Sign in to view achievements" });

  try {
    return res.json(await buildAccountAchievements(getSupabase(), userId));
  } catch (err) {
    console.error("Account: failed to refresh achievements", err);
    return res.status(500).json({ error: "Could not load achievements. Please try again." });
  }
});

// Competition recipes stay secret until the competition is public (see competition-kit.js)
async function getSecretCompetitionIds(supabase) {
  const { data, error } = await supabase
    .from("recipe_competitions")
    .select("id, event_date, voting_open, voting_closed_at");
  if (error) throw error;
  return (data || []).filter((c) => revealState(c) !== "public").map((c) => c.id);
}

function excludeSecretRecipes(query, secretIds) {
  if (!secretIds.length) return query;
  return query.or(`competition_id.is.null,competition_id.not.in.(${secretIds.join(",")})`);
}

// A Few Recipes — homepage: recently added recipes + sidebar data
app.get(["/recipes", "/recipes.html"], async (req, res) => {
  const currentUser =
    res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
  try {
    const supabase = getSupabase();
    const cols =
      "id, slug, title, description, author, author_slug, category, prep_time, image_url, competition_name, competition_medal, avg_score, created_at";
    const secretIds = await getSecretCompetitionIds(supabase);

    const [{ data: recentRecipes, error: recentError }, { data: topRated, error: topError }] =
      await Promise.all([
        excludeSecretRecipes(supabase.from("recipe_detail_view").select(cols), secretIds)
          .order("created_at", { ascending: false })
          .limit(5),
        excludeSecretRecipes(supabase.from("recipe_detail_view").select(cols), secretIds)
          .order("avg_score", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .limit(5),
      ]);
    if (recentError) throw recentError;
    if (topError) throw topError;

    // All competitions for the homepage grid (most recent first)
    const { data: allCompetitions, error: compError } = await supabase
      .from("recipe_competitions")
      .select("id, name, slug, event_date")
      .order("event_date", { ascending: false });
    if (compError) console.warn("recipe_competitions query error:", compError.message);

    const today = new Date().toISOString().slice(0, 10);
    const comps = allCompetitions || [];
    const latestComp = comps.find((c) => c.event_date && c.event_date < today) || null;
    // Upcoming competitions advertise via images/ad_<slug>.png linking to /<slug>
    const competitionAds = comps
      .filter(
        (c) =>
          c.slug &&
          c.event_date >= today &&
          fs.existsSync(path.join(__dirname, "images", `ad_${c.slug}.png`))
      )
      .reverse()
      .map((c) => ({ href: `/${c.slug}`, src: `/images/ad_${c.slug}.png`, name: c.name }));

    return res.render("recipe", {
      currentUser,
      recentRecipes: recentRecipes || [],
      topRated: topRated || [],
      latestCompetition: latestComp,
      competitionAds,
      allCompetitions: comps.filter((c) => !(c.event_date >= today)),
      sanitizeHtml,
    });
  } catch (err) {
    console.warn("Recipes homepage query failed:", err && err.message ? err.message : err);
    return res.render("recipe", {
      currentUser,
      recentRecipes: [],
      topRated: [],
      latestCompetition: null,
      allCompetitions: [],
      sanitizeHtml,
    });
  }
});

// A Few Recipes — all recipes index: filterable by category / competition
app.get(["/recipes/all", "/recipes/all.html"], async (req, res) => {
  const currentUser =
    res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
  const { category, competition, author } = req.query;

  try {
    const supabase = getSupabase();
    const cols =
      "id, slug, title, description, author, author_slug, category, prep_time, image_url, competition_name, competition_medal, avg_score, created_at";

    let query = supabase
      .from("recipe_detail_view")
      .select(cols)
      .order("avg_score", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });

    if (category) query = query.eq("category", category);
    if (competition) query = query.eq("competition_name", competition);
    if (author) query = query.eq("author_slug", author);

    // Authors still see their own secret entries under My Recipes
    const secretIds = await getSecretCompetitionIds(supabase);
    const isOwnList = !!(author && currentUser && author === currentUser.username);
    if (!isOwnList) query = excludeSecretRecipes(query, secretIds);

    const [{ data: allRecipes, error: recipesError }, { data: filterData }] = await Promise.all([
      query,
      excludeSecretRecipes(
        supabase.from("recipe_detail_view").select("category, competition_name"),
        secretIds
      ),
    ]);

    if (recipesError) throw recipesError;

    const tagRe = /<[^>]+>/g;
    const processed = (allRecipes || []).map((r) => ({
      ...r,
      plainDesc: (r.description || "")
        .replace(tagRe, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 200),
    }));

    const categories = [
      ...new Set((filterData || []).map((r) => r.category).filter(Boolean)),
    ].sort();
    const competitions = [
      ...new Set((filterData || []).map((r) => r.competition_name).filter(Boolean)),
    ].sort();

    return res.render("recipe", {
      currentUser,
      allRecipes: processed,
      categories,
      competitions,
      activeCategory: category || null,
      activeCompetition: competition || null,
      activeAuthor: author || null,
      recipe: null,
      recentRecipes: [],
      topRated: [],
      latestCompetition: null,
      sanitizeHtml,
    });
  } catch (err) {
    console.warn("Recipes all page query failed:", err && err.message ? err.message : err);
    return res.render("recipe", {
      currentUser,
      allRecipes: [],
      categories: [],
      competitions: [],
      activeCategory: null,
      activeCompetition: competition || null,
      recipe: null,
      recentRecipes: [],
      topRated: [],
      latestCompetition: null,
      sanitizeHtml,
    });
  }
});

// A Few Recipes — detail page: single recipe by slug
app.get("/recipe/:slug", (req, res) => {
  return res.redirect(`/recipes/${encodeURIComponent(req.params.slug)}`);
});

app.get("/recipes/:slug", async (req, res) => {
  const currentUser =
    res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
  const { slug } = req.params;

  // Reject obviously invalid slugs (too long or containing path separators/null bytes)
  if (!slug || slug.length > 200 || slug.includes("/") || slug.includes("\0")) {
    return res.redirect("/recipes");
  }

  try {
    const supabase = getSupabase();
    const { data: recipe, error } = await supabase
      .from("recipe_detail_view")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();

    if (error) throw error;
    if (!recipe) return res.redirect("/recipes");

    if (recipe.competition_id && !(currentUser && currentUser.username === recipe.author_slug)) {
      const secretIds = await getSecretCompetitionIds(supabase);
      if (secretIds.includes(recipe.competition_id)) return res.redirect("/recipes");
    }

    // Shape competition_result for the template
    const competition_result = recipe.competition_rank
      ? {
          medal: recipe.competition_medal,
          place:
            recipe.competition_rank === 1
              ? "1st Place"
              : recipe.competition_rank === 2
                ? "2nd Place"
                : "3rd Place",
          competition_name: recipe.competition_name,
        }
      : null;

    // Keep recipe comments independent from competition judging data.
    // If the table has not been migrated yet, skip comments gracefully.
    let recipeComments = [];
    const { data: commentsData, error: commentsError } = await supabase
      .from("recipe_comments")
      .select("id, user_id, guest_name, comment, created_at, updated_at")
      .eq("recipe_id", recipe.id)
      .order("created_at", { ascending: false });

    if (commentsError) {
      if (commentsError.code !== "42P01") {
        console.warn("recipe_comments query failed:", commentsError.message || commentsError);
      }
    } else if (Array.isArray(commentsData) && commentsData.length > 0) {
      const userIds = [...new Set(commentsData.map((c) => c.user_id).filter(Boolean))];
      const { data: commentUsers, error: usersError } = userIds.length
        ? await supabase.from("users").select("id, username, display_name").in("id", userIds)
        : { data: [], error: null };

      if (usersError) {
        console.warn("recipe_comments user lookup failed:", usersError.message || usersError);
      }

      const userMap = new Map(
        Array.isArray(commentUsers)
          ? commentUsers.map((u) => [
              u.id,
              {
                name: u.display_name || u.username || "User",
                username: u.username || null,
              },
            ])
          : []
      );

      recipeComments = commentsData
        .filter((c) => typeof c.comment === "string" && c.comment.trim().length > 0)
        .map((c) => {
          const user = c.user_id ? userMap.get(c.user_id) : null;
          return {
            id: c.id,
            body: c.comment,
            author: user ? user.name : c.guest_name || "Guest",
            author_slug: user ? user.username : null,
            created_at: c.updated_at || c.created_at,
          };
        });
    }

    return res.render("recipe", {
      currentUser,
      recipe: { ...recipe, competition_result, ingredient_sections: groupsFor(recipe) },
      allergenLabels: ALLERGEN_LABELS,
      recipeComments,
      recentRecipes: [],
      latestCompetition: null,
      sanitizeHtml,
    });
  } catch (err) {
    console.warn("Recipe detail query failed:", err && err.message ? err.message : err);
    return res.status(500).render("recipe", {
      currentUser,
      recipe: null,
      recentRecipes: [],
      topRated: [],
      latestCompetition: null,
    });
  }
});

// Shared helper to fetch assignments for SSR
async function fetchUserAssignments(supabase, user, eventStarted) {
  const assignments = [];
  if (supabase && user && user.id && eventStarted) {
    const { data, error } = await supabase
      .from("assignments")
      .select(
        `id, completed_at, outcome, triggered_at, challenges (id, title, description, brian_mode, success_metric, vs_user, vs_user_profile:users!vs_user(display_name, username))`
      )
      .eq("user_id", user.id)
      .eq("active", true)
      .order("assigned_at", { ascending: true });
    if (!error && Array.isArray(data)) {
      const sorted = data.slice().sort((a, b) => {
        const grp = (r) => (r.completed_at ? 2 : r.triggered_at ? 0 : 1);
        return grp(a) - grp(b);
      });
      sorted.forEach((row) => assignments.push(row));
    }
  }
  let assignmentsJson = JSON.stringify(assignments) || "[]";
  assignmentsJson = assignmentsJson
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return { assignments, assignmentsJson };
}

// Serve static files from workspace root
// Rendered routes (prefer explicit server-rendered pages where desired)
app.get(["/dashboard", "/dashboard.html"], async (req, res) => {
  try {
    const supabase = getSupabase();
    const user = res.locals && res.locals.navData && res.locals.navData.user;
    const eventStarted = !!(res.locals.navData && res.locals.navData.eventStarted);
    const challengesEnabled = !!(res.locals.navData && res.locals.navData.challengesEnabled);
    const { assignments, assignmentsJson } = await fetchUserAssignments(
      supabase,
      user,
      eventStarted
    );
    try {
      console.debug(`Dashboard: assignmentsJson length=${assignmentsJson.length}`);
    } catch (e) {}
    return res.render("dashboard", {
      assignments,
      assignmentsJson,
      eventStarted,
      challengesEnabled,
    });
  } catch (err) {
    console.warn("Dashboard server render failed to fetch assignments:", err && err.message);
    const assignmentsJson = JSON.stringify([]);
    return res.render("dashboard", {
      assignments: [],
      assignmentsJson,
      eventStarted: false,
      challengesEnabled: false,
    });
  }
});

// Leaderboard: server-rendered to include navigation partial
app.get(["/leaderboard", "/leaderboard.html"], (req, res) => {
  return res.render("leaderboard");
});

// Scoreboard: server-rendered Brispace ranking based on visitor-eligible achievements
app.get(["/scoreboard", "/scoreboard.html"], async (req, res) => {
  try {
    const supabase = getSupabase();
    const [leaderboardResult, publicProfilesResult] = await Promise.all([
      supabase
        .from("brispace_leaderboard")
        .select(
          "user_id, username, display_name, headshot, achievement_points, achievements_completed"
        )
        .order("achievement_points", { ascending: false })
        .order("achievements_completed", { ascending: false }),
      supabase.from("user_profile_view").select("user_id").eq("is_published", true),
    ]);

    const { data, error } = leaderboardResult;
    const { data: publicProfiles, error: publicProfilesError } = publicProfilesResult;

    if (error) throw error;
    if (publicProfilesError) throw publicProfilesError;

    const rows = Array.isArray(data) ? data : [];
    const publicUserIds = new Set(
      (Array.isArray(publicProfiles) ? publicProfiles : [])
        .map((row) => row.user_id)
        .filter(Boolean)
    );
    const publicRows = rows.filter((row) => publicUserIds.has(row.user_id));
    const rankedUsers = publicRows.map((row, idx) => ({ ...row, rank: idx + 1 }));

    const currentUser =
      res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
    const isSignedIn = !!currentUser;
    const mediaState = buildMediaSlots({
      req,
      isSignedIn,
      slotPlan: [
        { key: "mainPromo", area: "main", count: 1, includeTypes: ["ad"] },
        { key: "sidebar", area: "sidebar", count: 2, includeTypes: ["ad"] },
      ],
    });

    return res.render("scoreboard", {
      rankedUsers,
      podiumUsers: rankedUsers.slice(0, 3),
      currentUser,
      adSlots: mediaState.slots,
      adCatalogKeys: mediaState.adKeys,
      sidebarTest: mediaState.test,
      hasGifStepper: mediaState.anyGifStepper,
      isSignedIn,
      leaderboardGeneratedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("Brispace scoreboard query failed:", err && err.message ? err.message : err);
    const currentUser =
      res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
    const mediaState = buildMediaSlots({
      req,
      isSignedIn: false,
      slotPlan: [
        { key: "mainPromo", area: "main", count: 1, includeTypes: ["ad"] },
        { key: "sidebar", area: "sidebar", count: 2, includeTypes: ["ad"] },
      ],
    });
    return res.render("scoreboard", {
      rankedUsers: [],
      podiumUsers: [],
      currentUser,
      adSlots: mediaState.slots,
      adCatalogKeys: mediaState.adKeys,
      sidebarTest: mediaState.test,
      hasGifStepper: mediaState.anyGifStepper,
      isSignedIn: false,
      leaderboardGeneratedAt: new Date().toISOString(),
    });
  }
});

// Challenge Workshop: server-rendered to include navigation partial
app.get(["/challenges-submit", "/challenges-submit.html"], (req, res) => {
  return res.render("challenges-submit");
});

// Admin: server-rendered landing with dashboard and login
app.get(["/admin", "/admin.html"], (req, res) => {
  const currentUser =
    res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
  return res.render("admin", { currentUser });
});

// Admin Approvals: server-rendered to include navigation partial
app.get(["/admin-approvals", "/admin-approvals.html"], (req, res) => {
  return res.render("admin-approvals");
});

// Cocktail Judging: server-rendered to include navigation partial
app.get(["/cocktail-judging", "/cocktail-judging.html"], (req, res) => {
  return res.render("cocktail-judging");
});

// Direct-access rubric page for sharing a judge link without adding it to nav
app.get(["/cocktail-rubric", "/cocktail-rubric.html"], (req, res) => {
  return res.sendFile(path.join(__dirname, "cocktail-rubric.html"));
});

// Challenges: server-rendered to include navigation partial
app.get(["/challenges", "/challenges.html"], async (req, res) => {
  try {
    const supabase = getSupabase();
    const user = res.locals && res.locals.navData && res.locals.navData.user;
    const eventStarted = !!(res.locals.navData && res.locals.navData.eventStarted);
    const challengesEnabled = !!(res.locals.navData && res.locals.navData.challengesEnabled);
    const { assignments, assignmentsJson } = await fetchUserAssignments(
      supabase,
      user,
      eventStarted
    );
    return res.render("challenges", {
      assignments,
      assignmentsJson,
      eventStarted,
      challengesEnabled,
    });
  } catch (err) {
    const assignmentsJson = JSON.stringify([]);
    return res.render("challenges", {
      assignments: [],
      assignmentsJson,
      eventStarted: false,
      challengesEnabled: false,
    });
  }
});

// Event Info: server-rendered to include navigation partial (myspace style)
app.get(["/event-info", "/event-info.html"], (req, res) => {
  return res.render("event-info");
});

// On a Stick guest list: active registrations with totals
app.get("/on-a-stick/guest-list", async (req, res) => {
  try {
    const supabase = getSupabase();
    const { data: competition, error } = await supabase
      .from("recipe_competitions")
      .select("id")
      .eq("slug", "on-a-stick")
      .maybeSingle();
    if (error) throw error;
    if (!competition) return res.status(404).send("Competition not found");

    const { data: regs, error: regErr } = await supabase
      .from("competition_registrations")
      .select("role, users ( display_name, username )")
      .eq("competition_id", competition.id)
      .eq("status", "active")
      .order("created_at");
    if (regErr) throw regErr;

    const guests = (regs || []).map((r) => ({
      role: r.role,
      name: (r.users && (r.users.display_name || r.users.username)) || "Guest",
    }));
    return res.render("on-a-stick-guest-list", {
      entrants: guests.filter((g) => g.role === "entrant"),
      judges: guests.filter((g) => g.role === "judge"),
    });
  } catch (err) {
    console.error("GET /on-a-stick/guest-list error:", err);
    return res.status(500).send("Failed to load guest list");
  }
});

// Competition Kit: standalone themed pages per competition (/competitions/:slug/...)
const competitionsApi = require("./routes/api-competitions");
const KIT_THEME_CACHE = new Map();

// Skin = css/competitions/<theme>.css; partials fall back from themes/<theme>/ to partials/
function kitTheme(theme) {
  const key = /^[a-z0-9-]+$/.test(theme || "") ? theme : null;
  if (KIT_THEME_CACHE.has(key)) return KIT_THEME_CACHE.get(key);
  const exists = (...parts) => fs.existsSync(path.join(__dirname, ...parts));
  const partial = (name) =>
    key && exists("templates", "competitions", "themes", key, `${name}.ejs`)
      ? `themes/${key}/${name}`
      : `partials/${name}`;
  const kit = {
    key,
    css: key && exists("css", "competitions", `${key}.css`) ? `/css/competitions/${key}.css` : null,
    headExtra: partial("head-extra"),
    header: partial("header"),
    footer: partial("footer"),
  };
  if (process.env.NODE_ENV === "production") KIT_THEME_CACHE.set(key, kit);
  return kit;
}

function kitLocals(competition, page, extra = {}) {
  const base = `/competitions/${competition.slug}`;
  const hasRoot = (file) => fs.existsSync(path.join(__dirname, file));
  return {
    competition,
    page,
    state: revealState(competition),
    kit: kitTheme(competition.theme),
    links: {
      landing: hasRoot(`${competition.slug}.html`) ? `/${competition.slug}` : null,
      judge: `${base}/judge`,
      enter: `${base}/enter`,
      results: `${base}/results`,
      rubric: `${base}/rubric`,
    },
    ...extra,
  };
}

async function findKitCompetition(req, res) {
  const [competition, isAdmin] = await Promise.all([
    competitionsApi.getCompetitionBySlug(req.params.slug),
    isAdminUser(requireSignedUser(req)),
  ]);
  // Templates read this through res.locals (admin bar + full nav)
  res.locals.isKitAdmin = isAdmin;
  if (!competition) res.status(404).send("Competition not found");
  return competition;
}

app.get("/competitions/:slug", async (req, res) => {
  try {
    const competition = await findKitCompetition(req, res);
    if (!competition) return;
    const { links } = kitLocals(competition, null);
    return res.redirect(links.landing || links.judge);
  } catch (err) {
    console.error("GET /competitions/:slug error:", err);
    return res.status(500).send("Failed to load competition");
  }
});

// Judge + enter pages ship the same payload the API returns (already privacy-filtered)
app.get(["/competitions/:slug/judge", "/competitions/:slug/enter"], async (req, res) => {
  try {
    const competition = await findKitCompetition(req, res);
    if (!competition) return;
    const page = req.path.endsWith("/enter") ? "enter" : "judge";
    const payload = await competitionsApi.buildCompetitionPayload(
      competition,
      requireSignedUser(req)
    );
    return res.render(
      `competitions/${page}`,
      kitLocals(competition, page, { payloadJson: jsonForScript(payload) })
    );
  } catch (err) {
    console.error(`GET ${req.path} error:`, err);
    return res.status(500).send("Failed to load page");
  }
});

app.get("/competitions/:slug/results", async (req, res) => {
  try {
    const competition = await findKitCompetition(req, res);
    if (!competition) return;
    const locals = kitLocals(competition, "results", { rows: null, categoryAverages: {} });
    if (locals.state !== "public") return res.render("competitions/results", locals);

    const supabase = getSupabase();
    const [{ data: rows, error: rowsErr }, { data: avgRows, error: avgErr }] = await Promise.all([
      supabase
        .from("competition_leaderboard_view")
        .select("*")
        .eq("competition_id", competition.id)
        .order("competition_rank"),
      supabase
        .from("competition_category_averages_view")
        .select("entry_id, category_label, avg_score, sort_order")
        .eq("competition_id", competition.id)
        .order("sort_order"),
    ]);
    if (rowsErr) throw rowsErr;
    if (avgErr) throw avgErr;

    (avgRows || []).forEach((a) => {
      (locals.categoryAverages[a.entry_id] = locals.categoryAverages[a.entry_id] || []).push(a);
    });
    locals.rows = rows || [];
    return res.render("competitions/results", locals);
  } catch (err) {
    console.error("GET /competitions/:slug/results error:", err);
    return res.status(500).send("Failed to load results");
  }
});

app.get("/competitions/:slug/rubric", async (req, res) => {
  try {
    const competition = await findKitCompetition(req, res);
    if (!competition) return;
    const locals = kitLocals(competition, "rubric");

    const { data: categories, error } = await getSupabase()
      .from("competition_categories")
      .select("key, label, description, weight, sort_order, levels")
      .eq("competition_id", competition.id)
      .order("sort_order");
    if (error) throw error;
    const cats = categories || [];
    // Optional theme prose: themes/<theme>/rubric/<categoryKey>.ejs and rubric/footer.ejs
    const rubricPartial = (name) =>
      locals.kit.key &&
      /^[a-z0-9_-]+$/.test(name) &&
      fs.existsSync(
        path.join(
          __dirname,
          "templates",
          "competitions",
          "themes",
          locals.kit.key,
          "rubric",
          `${name}.ejs`
        )
      )
        ? `themes/${locals.kit.key}/rubric/${name}`
        : null;
    locals.categories = cats.map((c) => ({ ...c, notesPartial: rubricPartial(c.key) }));
    locals.rubricFooter = rubricPartial("footer");
    locals.maxTotal = cats.reduce((sum, c) => sum + 5 * c.weight, 0);
    return res.render("competitions/rubric", locals);
  } catch (err) {
    console.error("GET /competitions/:slug/rubric error:", err);
    return res.status(500).send("Failed to load rubric");
  }
});

// Full recipe: public once the competition is public; before that, author only
app.get("/competitions/:slug/recipes/:recipeSlug", async (req, res) => {
  try {
    const competition = await findKitCompetition(req, res);
    if (!competition) return;
    const { recipeSlug } = req.params;
    if (!recipeSlug || recipeSlug.length > 200) return res.status(404).send("Recipe not found");

    const supabase = getSupabase();
    const { data: recipe, error } = await supabase
      .from("recipes")
      .select(
        "id, user_id, title, slug, description, ingredients, ingredient_groups, steps, notes, prep_time, cook_time, servings, allergens, allergens_other, image_url, users ( username, display_name ), recipe_competition_entries!inner ( competition_id )"
      )
      .eq("slug", recipeSlug)
      .eq("recipe_competition_entries.competition_id", competition.id)
      .maybeSingle();
    if (error) throw error;

    const locals = kitLocals(competition, "recipe");
    const isAuthor = !!recipe && recipe.user_id === requireSignedUser(req);
    if (!recipe || (locals.state !== "public" && !isAuthor)) {
      return res.status(404).send("Recipe not found");
    }

    let result = null;
    if (locals.state === "public") {
      const { data } = await supabase
        .from("competition_leaderboard_view")
        .select("competition_rank, competition_medal, final_score")
        .eq("competition_id", competition.id)
        .eq("recipe_id", recipe.id)
        .maybeSingle();
      result = data || null;
    }

    return res.render("competitions/recipe", {
      ...locals,
      recipe,
      author: (recipe.users && (recipe.users.display_name || recipe.users.username)) || "Someone",
      groups: groupsFor(recipe),
      allergenLabels: ALLERGEN_LABELS,
      isAuthor,
      result,
    });
  } catch (err) {
    console.error("GET competition recipe error:", err);
    return res.status(500).send("Failed to load recipe");
  }
});

// Walktober pages ship their first data in the HTML; the API is used for refreshes after edits
const apiWalktoberRouter = require("./routes/api-walktober");
const WALKTOBER_PAYLOADS = {
  walktober: apiWalktoberRouter.buildSeasonPayload,
  "walktober-leaderboard": apiWalktoberRouter.buildLeaderboardPayload,
};

function calendarWeeks(startsOn) {
  const [year, month] = startsOn.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Math.ceil((firstWeekday + daysInMonth) / 7);
}

function renderWalktober(view) {
  return async (req, res) => {
    try {
      const season = await apiWalktoberRouter.getLatestSeason();
      if (!season) return res.status(404).send("Walktober isn't set up yet");

      const currentUser =
        res.locals.navData && res.locals.navData.user ? res.locals.navData.user : null;
      const isSignedIn = !!currentUser;
      const mediaState = buildMediaSlots({
        req,
        isSignedIn,
        slotPlan: [{ key: "sidebar", area: "sidebar", count: 2, includeTypes: ["ad"] }],
      });
      const walktober = await WALKTOBER_PAYLOADS[view](
        season,
        apiWalktoberRouter.getSignedUserId(req),
        { preview: req.query.preview === "results" }
      );

      return res.render(view, {
        year: season.year,
        walktober,
        walktoberJson: jsonForScript(walktober),
        calendarWeeks: calendarWeeks(season.starts_on),
        currentUser,
        isSignedIn,
        isAdmin: !!(currentUser && currentUser.isAdmin),
        adSlots: mediaState.slots,
        adCatalogKeys: mediaState.adKeys,
        hasGifStepper: mediaState.anyGifStepper,
      });
    } catch (err) {
      console.error(`GET ${req.path} error:`, err);
      return res.status(500).send("Failed to load Walktober");
    }
  };
}

app.get(["/walktober", "/walktober.html"], renderWalktober("walktober"));
app.get("/walktober/leaderboard", renderWalktober("walktober-leaderboard"));

// Advent pages ship their first data in the HTML too; same shapes as GET /api/advent/:year[...]
const apiAdventRouter = require("./routes/api-advent");
const { EVENT_NAME: ADVENT_NAME } = require("./js/constants/advent");
// Read by partials/advent-head.ejs (dev-only date override, null otherwise)
app.locals.adventDevToday = apiAdventRouter.DEV_TODAY;

function renderAdvent(view, buildPayload) {
  return async (req, res) => {
    try {
      const season = await apiAdventRouter.getLatestSeason();
      if (!season) return res.status(404).send(`${ADVENT_NAME} isn't set up yet`);
      const userId = apiAdventRouter.getSignedUserId(req);
      const payload = await buildPayload(season, userId, req, res);
      if (!payload) return;
      return res.render(view, {
        year: season.year,
        eventName: ADVENT_NAME,
        advent: payload,
        adventJson: jsonForScript(payload),
      });
    } catch (err) {
      console.error(`GET ${req.path} error:`, err);
      return res.status(500).send(`Failed to load ${ADVENT_NAME}`);
    }
  };
}

app.get(
  ["/advent", "/advent.html"],
  renderAdvent("advent", async (season, userId, req) =>
    apiAdventRouter.buildScenePayload(season, userId, {
      previewResults: await apiAdventRouter.readResultsPreview(req, userId),
    })
  )
);
// Standalone ski game: no site shell; signed-out visitors can play but not save
app.get(
  "/advent/ski",
  renderAdvent("advent-ski", (season, userId) => apiAdventRouter.buildSkiPayload(season, userId))
);
app.get(
  "/advent/ski/leaderboard",
  renderAdvent("advent-ski-leaderboard", (season, userId) =>
    apiAdventRouter.buildSkiPayload(season, userId)
  )
);
app.get(
  "/advent/join",
  renderAdvent("advent-join", (season, userId, req, res) => {
    if (!userId) {
      res.redirect("/advent");
      return null;
    }
    return apiAdventRouter.buildJoinPayload(season, userId);
  })
);
app.get(
  "/advent/day/:day",
  renderAdvent("advent-day", async (season, userId, req, res) => {
    const day = apiAdventRouter.parseDay(req.params.day);
    // Independent lookups run together; the participant is reused by the payload
    const [dayRow, preview, participant] = await Promise.all([
      day ? apiAdventRouter.getDay(season.year, day) : null,
      apiAdventRouter.readPreview(req, userId),
      apiAdventRouter.getParticipant(season.year, userId),
    ]);
    if (!dayRow) {
      res.redirect("/advent");
      return null;
    }
    if (!preview && userId && !participant) {
      res.redirect("/advent/join");
      return null;
    }
    return apiAdventRouter.buildDayPayload(season, dayRow, userId, preview, participant);
  })
);
// Rest-day guided meditation: standalone snow scene (no site shell), Exit goes back to the gate
app.get(
  "/advent/day/:day/meditate",
  renderAdvent("advent-meditate", async (season, userId, req, res) => {
    const day = apiAdventRouter.parseDay(req.params.day);
    const [dayRow, preview, participant] = await Promise.all([
      day ? apiAdventRouter.getDay(season.year, day) : null,
      apiAdventRouter.readPreview(req, userId),
      apiAdventRouter.getParticipant(season.year, userId),
    ]);
    const payload =
      dayRow &&
      (await apiAdventRouter.buildMeditationPayload(season, dayRow, userId, preview, participant));
    if (!payload) {
      res.redirect(dayRow ? `/advent/day/${day}` : "/advent");
      return null;
    }
    return payload;
  })
);
// Content dashboard: admins only; everyone else lands on the calendar
app.get(
  "/advent/admin",
  renderAdvent("advent-admin", async (season, userId, req, res) => {
    if (!userId || !(await isAdminUser(userId))) {
      res.redirect("/advent");
      return null;
    }
    return apiAdventRouter.buildAdminPayload(season);
  })
);

// Mount API/auth routes BEFORE static so they are never shadowed by file serving
const usersRouter = require("./routes/users");
app.use("/users", usersRouter);
const apiUsersRouter = require("./routes/api-users");
app.use("/api", apiUsersRouter);
const apiCompetitionsRouter = require("./routes/api-competitions");
app.use("/api", apiCompetitionsRouter);
app.use("/api", apiWalktoberRouter);
app.use("/api", apiAdventRouter);
const apiWalletRouter = require("./routes/api-wallet");
app.use("/api", apiWalletRouter);
const authRouter = require("./routes/auth");
app.use("/auth", authRouter);

// Notifications route (push subscriptions, send/list/mark-read)
const notificationsRouter = require("./routes/notifications");
app.use("/notifications", notificationsRouter);

// Only top-level .html pages and a few root files are public; source, sql, docs, etc. stay private
const PUBLIC_ROOT_FILES = new Set(["robots.txt", "sw-notifications.js"]);
const rootStatic = express.static(__dirname, { index: false });
app.use((req, res, next) => {
  let name;
  try {
    name = decodeURIComponent(req.path.slice(1));
  } catch {
    return next();
  }
  const isRootFile = name && !/[\\/]/.test(name);
  const isPublic = isRootFile && (name.endsWith(".html") || PUBLIC_ROOT_FILES.has(name));
  return isPublic ? rootStatic(req, res, next) : next();
});

app.listen(port, () => {
  console.log(`Birthday App server running at http://localhost:${port}`);
});
