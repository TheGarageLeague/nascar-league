# Putting the Anchor NW NASCAR League online

This takes about 30 minutes and costs nothing. You'll set up two free services:

- **Firebase** (Google) stores the players, picks and results, and handles sign-in.
- **GitHub** hosts the website and runs the nightly job that hands out random picks and posts results on Monday mornings.

Until step 4 is done, the site runs in **demo mode**: it works, but it saves only in your own browser.

## What's in this folder

| File | What it is |
|---|---|
| `index.html` | The website |
| `league-core.js` | The league rules: scoring, deadlines, random picks. Used by both the site and the job |
| `config.js` | Your Firebase details and the admin email. You fill this in at step 4 |
| `firestore.rules` | The database rules that stop players changing other people's picks or picking after a deadline |
| `job/` | The nightly and Monday job |
| `.github/workflows/league-job.yml` | The job's schedule |

## 1. Create the Firebase project

1. Go to **console.firebase.google.com** and sign in with a Google account.
2. Click **Create a project**. Name it something like `anchornw-nascar`. You can turn Google Analytics off.
3. Stay on the free **Spark** plan. Nothing here needs a paid plan or a card.

## 2. Turn on sign-in

1. In the left menu, open **Build → Authentication** and click **Get started**.
2. On the **Sign-in method** tab, choose **Email/Password**, switch on the first option (**Email/Password**), and click **Save**. Leave "Email link" off.

## 3. Create the database and its rules

1. Open **Build → Firestore Database** and click **Create database**.
2. Pick a location in the US (the default is fine) and choose **Start in production mode**.
3. Open `firestore.rules` from this folder in Notepad. Replace `ADMIN_EMAIL` with your own email address. It appears once, near the top.
4. Copy everything in the file. In Firebase, open the **Rules** tab, delete what's there, paste, and click **Publish**.

## 4. Connect the site to Firebase

1. In Firebase, click the gear icon → **Project settings**. Under **Your apps**, click the web icon `</>`.
2. Give the app a nickname, leave "Firebase Hosting" unticked, and click **Register app**.
3. Firebase shows a block of code with `apiKey`, `authDomain`, `projectId` and `appId`. Copy those four values into `config.js`, between the quotes.
4. In `config.js`, change `admin@example.com` to your email, the same one you used in step 3.

These four values aren't secret: every visitor's browser needs them to reach the database. The database rules are what keep the data safe.

## 5. Put the site on GitHub

1. Go to **github.com** and create a free account.
2. Click **+ → New repository**. Name it `nascar-league`, choose **Public**, and click **Create repository**.
3. On the new repository's page, click **uploading an existing file**. Drag in everything from this folder, including the `job` and `.github` folders. Click **Commit changes**.
   - If the `.github` folder doesn't come through, click **Add file → Create new file**, type `.github/workflows/league-job.yml` as the name, paste in the contents of that file, and commit.
4. Open **Settings → Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose **main** and **/ (root)**, and click **Save**.
5. After a minute or two the page shows your site's address, like `https://yourname.github.io/nascar-league/`.
6. Back in Firebase, open **Authentication → Settings → Authorized domains**, click **Add domain**, and add `yourname.github.io` (your own GitHub name).

## 6. Set up the nightly and Monday job

The job needs a key that lets it write to the database. **This key is a password. Never send it to anyone or put it in a file in the repository.**

1. In Firebase, open **Project settings → Service accounts** and click **Generate new private key**. A file downloads.
2. In GitHub, open your repository's **Settings → Secrets and variables → Actions** and click **New repository secret**.
3. Name it `FIREBASE_SERVICE_ACCOUNT`. Open the downloaded file in Notepad, copy all of it, and paste it in as the value. Click **Add secret**.
4. Delete the downloaded file.
5. Open the **Actions** tab. If GitHub asks, click to enable workflows. Choose **League job**, then **Run workflow**. After a minute, open the run. It should end with "No random picks were due" and "No races are waiting for results."

The job then runs by itself:

- **Every night at about 12:10 AM Pacific**, it gives a random driver to anyone who missed that night's deadline.
- **Monday from 4 AM Pacific**, it reads NASCAR's results feed and enters the results. If the feed isn't ready yet, it tries again four more times that day.

NASCAR doesn't officially support this feed, so it could change without warning. If results don't appear on a Monday, enter them yourself on **Weekly results**.

## 7. Become the admin

1. Open your site, go to **My picks**, enter your admin email and a password, and click **Create account**.
2. Open the **Admin** tab and click **Send confirmation email**. Click the link in the email (check your spam folder), then come back and click **I've confirmed it**.
3. Go to **My picks** to join the league yourself.

Firebase's emails come from an address like `noreply@anchornw-nascar.firebaseapp.com`.

## 8. Test, then invite everyone

1. Ask 2 or 3 coworkers to create accounts, join and make picks. Check that each of them can change only their own picks.
2. Send the link to the office by **February 1**. Entries close at **11:59 PM Pacific on Saturday, February 20**, the night before the Daytona 500.

## Good to know

- **Who sees what:** anyone with the link can see nicknames, first names, picks and results. Emails stay private. You can see the list of accounts in Firebase under **Authentication → Users**.
- **Forgotten passwords:** players click **Forgot your password?** on the sign-in form.
- **Late entries:** entries close at the first deadline. After that, only you, as admin, could add a player, and the site doesn't have a button for that yet.
- **Changing the drivers or schedule:** the driver list and race dates are in `league-core.js`, and the deadlines are also written into `firestore.rules`. Change both together, and paste the new rules into Firebase.
- **Free limits:** Firebase's free plan allows 50,000 reads a day, which is far more than a league this size uses.
