# Portfolio and reporting deployment

## Local development

Run `npm ci`, then `npm run dev` from the project directory. Use `npm run build` to create the production build and `npm run preview` to preview it.

## Cloudinary documents

The document uploader defaults to the cloud name `forclaims`. Set `VITE_CLOUDINARY_CLOUD_NAME` to change it and `VITE_CLOUDINARY_UPLOAD_PRESET` to the name of an existing upload preset. The browser uploader uses the preset and does not use the supplied API key.

The upload stores the file in Cloudinary and saves its link and project details in the existing documents collection. A document is visible in the project and claim compliance views after its record is saved. Without a preset, the upload button remains disabled.

## Vercel

1. Import the repository into Vercel and select the Vite framework preset.
2. Set the build command to `npm run build` and the output directory to `dist`.
3. Add the application's existing environment values and the Cloudinary variables above in the Vercel project settings for the intended deployment environment.
4. Deploy and open the generated URL. Rebuild after changing build-time environment values.

See the [Vite deployment guide](https://vercel.com/docs/frameworks/frontend/vite) and [environment variable guide](https://vercel.com/docs/environment-variables/managing-environment-variables).

## View behavior

Project favorites and the personal archive are stored in the current browser. Projects already marked inactive appear in the archive. Claim aging measures days since the claim period end. Retention report rows show cumulative balances, so adding multiple rows can double-count retention.
