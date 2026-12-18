
## What it does

You can browse the roles, search by title, company or location, and save the ones you want to revisit. Saved roles appear in their own list, where you can remove them. The layout works on desktop and mobile, and the page shows a helpful message when a search has no matches or a request fails.

The API has three saved-job routes:

- `GET /api/saved` returns the saved roles.
- `POST /api/saved` accepts `{ "jobId": "j1" }` and saves that job.
- `DELETE /api/saved/:jobId` removes a saved job.

## Run it

You’ll need Node.js 20 or newer. There are no packages to install.

```sh
npm start
```

Then open **http://localhost:3000**. The first time you save a role, the server creates `.data/saved-jobs.json` to keep it there after a restart. The optional `.env.example` file shows how to change the port or storage-file location.

## Run the tests

Open another terminal in the project folder and run:

```sh
npm test
```

The tests cover the original job search functions and the saved-job API, including duplicate saves, unknown IDs, removing a role, and keeping saved roles after restarting the server.

## One choice I made

I save job IDs rather than copies of the full job descriptions. That keeps the sample small and lets `jobs.json` remain the one source for job details. A small JSON file is enough for this demo, so there’s no database or package setup to maintain.

## What I’d do next

If people were using this for real, I’d give each person their own saved list instead of sharing one list on the server. I’d also add a browser test to check the save and remove buttons from a user’s point of view.


