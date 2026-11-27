# GitHub Integration Setup

This document explains how to set up the server-side GitHub API integration used by submissions, moderation, and source research.

## Overview

When a user submits a new micronation or organization entry, the system creates a GitHub issue containing the entry data. **Firebase is no longer used for new entries** - all submissions go directly to GitHub issues for review. Administrators review the issues and add approved entries to the public JSON files (`public/micronations.json` and `public/organizations.json`).

## Setup Instructions

### 1. Create a GitHub Personal Access Token

1. Go to GitHub Settings → Developer settings → Personal access tokens → Tokens (classic)
2. Click "Generate new token (classic)"
3. Give it a descriptive name (e.g., "Micronational Directory - Issue Creator")
4. For a fine-grained token, grant this repository **Actions: Read and write**, **Contents: Read and write**, and **Issues: Read and write**. A classic token needs `repo` and `workflow` scopes.
5. Click "Generate token"
6. **Important**: Copy the token immediately - you won't be able to see it again

### 2. Configure the server environment

Set the token in `.env` for local development and as a server-only environment variable in Vercel:

```env
GITHUB_WORKFLOW_TOKEN=your_github_token_here
```

The repository is configured in server code as `ryaben/the-micronational-directory`. Do not use a `VITE_` prefix: the frontend now calls same-origin server endpoints, so the token remains private.

### 3. Verify Configuration

After setting up the environment variable, restart your development server:

```bash
npm run dev
```

### 4. Configure Firestore user profile access

Public directory JSON stores author UIDs. The app loads `displayName` values from the public-readable `users/{uid}` documents only when a view needs contributor names. Private settings, favorites, and emails live in `usersPrivate/{uid}`. The client store keeps one user record per UID and merges a moderator-only email into that record only when the email is requested. A signed-in user can read and update their own private document; verified moderators can read private user documents.

The user data and author UID migrations are complete.

Moderator permissions are controlled by `users/{uid}.isModerator`; a missing field means `false`. Set or remove the boolean in Firebase Console. Users cannot change the role through the web app. The complete proposed Firestore rules are documented in [FIRESTORE_USER_RULES.md](docs/FIRESTORE_USER_RULES.md); keep the project's other collection rules when updating them in Firebase Console.

The author UID migration is complete; both public JSON files now store Firebase UIDs as authors.

## How It Works

### Moderation email notifications

Moderation sends emails through the authenticated `/api/github` endpoint. It verifies the moderator's Firebase ID token, then reads the author's display name from `users/{uid}` and email from `usersPrivate/{uid}` using that same moderator token, so Firestore security rules authorize the private read. Approval and rejection emails are sent after the decision is recorded. Manual comment emails use the same endpoint. Legacy issues with an embedded author email remain supported. Email addresses are not copied into public issue comments or directory JSON, and no service account credential is used.

Configure these server-only Vercel environment variables before enabling moderation emails:

- `ZOHO_EMAIL`: the Zoho mailbox used as the sender.
- `ZOHO_APP_PASSWORD`: an app-specific password for that mailbox.

For local development, put the same values in `.env.local`; Vite passes them only to its local server API handler. The API uses `smtp.zoho.com` over SSL on port 465. Email delivery depends on the Zoho account's SMTP availability and sending limits. A failed email does not undo a moderation decision.

### Issue Creation Process

When a new entry is submitted:

1. The entry data is formatted for the JSON file structure
2. A GitHub issue is automatically created with:
   - **Title**: "New micronation submission: [Name]" or "New organization submission: [Name]"
   - **Labels**: `micronation` or `organization`, `new-entry`, `review-required`
   - **Body**: Contains the complete entry data in JSON format (ready to paste into the JSON file), along with submitter information

**Note**: Firebase is no longer used for new entry submissions. All data goes directly to GitHub issues.

### Review Process

Administrators should:

1. Review the GitHub issue
2. **If a flag/logo file was included:**
   - The file is provided as base64-encoded data in the issue
   - Decode the base64 data to get the PNG file
   - Save it to the appropriate folder:
     - Micronations → `public/images/flags/[name].png`
     - Organizations → `public/images/logos/[name].png`
   - Tools to decode base64: online decoders or command line tools
3. Verify the information (websites, social media, etc.)
4. If approved, add the entry to the appropriate JSON file:
   - Micronations → `public/micronations.json`
   - Organizations → `public/organizations.json`
5. The presence of an entry in the public JSON marks it as approved; no approval field is needed.
6. Close the GitHub issue

#### Handling Large Files

If the base64 data is truncated (marked with "... (truncated)"), the file may be too large for the GitHub issue body. In this case:
- Contact the submitter to request the file directly
- Or ask them to host it externally and provide a URL instead

### Issue Body Format

The issue body includes:

**With file upload:**
```markdown
## New Micronation Submission

A new micronation has been submitted for review. Please review the data below and add it to the corresponding JSON file if approved.

### ⚠️ Flag/Logo File Included

A flag file was uploaded. Please save it to the repository:

1. Download the base64-encoded image below
2. Decode it to get the PNG file
3. Save it as `public/images/flags/Example.png`
4. The JSON data below already references this path

**File name:** `Example.png`
**Base64 data:**
```
iVBORw0KGgoAAAANSUhEUgAA...
```

### Entry Data (JSON format)

```json
{
  "name": {
    "main": "Example",
    "mainAlt": "Example Alt",
    "title": "Principality of",
    "titleAlt": ""
  },
  "flag": "/images/flags/Example.png",
  "motto": "In God we trust",
  "type": ["Physical", "Digital"],
  "languages": ["English"],
  "capital": "Example City",
  "currency": "Example Dollar",
  "foundationDate": { "_seconds": 1234567890 },
  "location": { "_latitude": 0, "_longitude": 0 },
  "memberships": ["Organization Name"],
  "contactInfo": ["email@example.com"],
  "websites": ["https://example.com"],
}
```

### Submitted by
- Name: John Doe
- Email: john@example.com

### Action Required
1. Review the submitted data
2. If a file was included, save it to the appropriate folder as instructed above
3. Verify the information (websites, social media, etc.)
4. If approved, add the entry to `public/micronations.json`
5. The presence of an entry in the public JSON marks it as approved; no approval field is needed.
6. Close this issue
```

**With external URL:**
```markdown
## New Micronation Submission

A new micronation has been submitted for review. Please review the data below and add it to the corresponding JSON file if approved.

### Entry Data (JSON format)

```json
{
  "name": {
    "main": "Example",
    "mainAlt": "Example Alt",
    "title": "Principality of",
    "titleAlt": ""
  },
  "flag": "https://example.com/flag.png",
  "motto": "In God we trust",
  "type": ["Physical", "Digital"],
  "languages": ["English"],
  "capital": "Example City",
  "currency": "Example Dollar",
  "foundationDate": { "_seconds": 1234567890 },
  "location": { "_latitude": 0, "_longitude": 0 },
  "memberships": ["Organization Name"],
  "contactInfo": ["email@example.com"],
  "websites": ["https://example.com"],
}
```

### Submitted by
- Name: John Doe
- Email: john@example.com

### Action Required
1. Review the submitted data
2. If a file was included, save it to the appropriate folder as instructed above
3. Verify the information (websites, social media, etc.)
4. If approved, add the entry to `public/micronations.json`
5. The presence of an entry in the public JSON marks it as approved; no approval field is needed.
6. Close this issue
```

## Troubleshooting

### GitHub API Errors

If you see errors in the console related to GitHub:

1. **"GitHub credentials not configured"**: Check that all three environment variables are set correctly
2. **"GitHub API error: Bad credentials"**: Your token may be invalid or expired. Generate a new one
3. **"GitHub API error: Not Found"**: Check that the repo owner and repo name are correct

### Issue Creation Fails

If the issue creation fails:
- No data will be saved (neither Firebase nor GitHub)
- Check the browser console for error messages
- Verify your GitHub token has the correct permissions
- Ensure the repository exists and you have write access
- Verify all environment variables are set correctly

### File Upload Issues

If flag/logo file uploads fail:
- Ensure the file is a valid PNG image
- Check browser console for FileReader errors
- Consider using an external URL instead if the file is very large
- GitHub issues have size limits; large files may be truncated

## Security Notes

- **Never commit your `.env` file** to version control
- The `.env.example` file shows the required variables without actual values
- GitHub tokens should be treated as passwords
- Use the minimum required permissions for your token
- Consider using a GitHub App instead of a personal access token for production environments

## Additional Resources

- [GitHub Personal Access Tokens Documentation](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token)
- [GitHub REST API Documentation](https://docs.github.com/en/rest)
