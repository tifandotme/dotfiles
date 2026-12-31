# First launch on Cloudflare

The order that put pounce.tifan.me live without `cf deploy --force`. Paths are below `/accounts/{account_id}` of the Cloudflare API, unless they start with `/zones`. Read each request body in the API spec first.

1. **Create the Worker** with `POST /workers/workers`. A placeholder upload instead makes the first `cf deploy` stop with a conflict.
2. **Connect the repo** with `POST /builds/workers`. Use the launch branch as the production branch for now, and reuse a build token from `GET /builds/tokens`. Creating a token or key needs Tifan's yes.
3. **Deploy with the secrets.** The first deploy needs every secret that `cloudflare.config.ts` names. Set them as secret build variables, and make this the deploy command, with each name left empty in the file. `cf` takes the values from the build variables:

   ```sh
   printf 'NAME_ONE=\nNAME_TWO=\n' > .env.first && bunx cf deploy --secrets-file .env.first
   ```

   After it succeeds, set the deploy command to `bunx cf deploy`, and then delete the build copies of the secrets.

4. **Test on `workers.dev`.** Turn the address on with `POST /workers/scripts/{name}/subdomain`, and allow it in Turnstile if the site uses that. Check pages, headers, redirects, server routes and outgoing calls.
5. **Point Workers Builds at `master` and turn on previews** in one `PATCH /builds/workers/{script_tag}`. It must include `previews_base_config`, with `bunx cf previews deploy` as its deploy command, or it fails with error 12059.
6. **Merge**, and wait for the `master` build to succeed. With `workersDev: false`, this also closes the `workers.dev` address.
7. **Switch the domain** after Tifan says yes. Save the old DNS record, delete it with `DELETE /zones/{zone_id}/dns_records/{id}`, then attach the domain with `PUT /workers/domains`. Attaching fails while the old record exists. If it still fails, restore the record.
8. **Clean up:** remove the `workers.dev` address from Turnstile.

Done when the live domain serves the new site, its pages and one server route work, and a preview build has succeeded.
