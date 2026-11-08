# Deploying Campus Lost & Found

The app is two pieces: an Express API (`backend/`) and a static React build
(`frontend/`). `render.yaml` describes both for [Render](https://render.com);
any Node host plus any static host works the same way.

## 1. Database: MongoDB Atlas

1. Create a free cluster at <https://www.mongodb.com/atlas>.
2. Add a database user and allow your host's outbound IPs (or `0.0.0.0/0`).
3. Copy the connection string into `MONGO_URI`, e.g.
   `mongodb+srv://<user>:<password>@<cluster>/campus-lost-found`.

On first start the API creates the indexes it needs (`syncIndexes`).

## 2. Photos: Cloudinary

Most hosts wipe the local disk on every deploy, so set `CLOUDINARY_URL`
(`cloudinary://<api-key>:<api-secret>@<cloud-name>`, from the Cloudinary
dashboard). Photos then go to the `campus-lost-found/items` folder. Without it,
photos are written to `backend/uploads` (fine locally, lost on redeploy).

## 3. Email (verification, password reset, alerts)

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`.
In production there is no console fallback: without SMTP, students cannot
receive their verification link.

## 4. Render

1. Push this repo to GitHub and choose **New > Blueprint** in Render.
2. Fill in the `sync: false` variables:
   - API: `MONGO_URI`, `FRONTEND_URL` (the static site URL), `CLOUDINARY_URL`,
     SMTP settings, optionally `ALLOWED_EMAIL_DOMAINS=pict.edu`.
   - Web: `VITE_API_BASE_URL` = `https://<api-service>.onrender.com/api`.
3. Deploy. `TRUST_PROXY=1` is preset so per-IP rate limits see real clients.

## 5. After the first deploy

- Register your own account, verify it, then promote it to guard from your
  machine: `MONGO_URI=<atlas uri> npm run make-admin -- you@pict.edu`
  (or from the guard UI once one guard exists).
- The demo guard (`guard@pict.edu`) is never created when `NODE_ENV=production`.

## Notes

- Live alerts (Server-Sent Events) keep one connection per open tab. Run a
  single API instance, or add a shared pub/sub (e.g. Redis) before scaling out.
- The expiry sweep runs inside the API process every hour.
