# Changelog

## 1.2.3

- Adding or switching to an account without a login now asks for the window reload first. Signing in without it could
  replace the login of the previous account.
- Switching to a signed-in account no longer needs a reload: new chats use it right away (Claude Code 2.1.271 or later).
- Your other variables are kept when `claudeCode.environmentVariables` is written as an object.
- An account folder set by hand is added to the list instead of being lost on the first switch.
- Paths that start with `~` work. Other paths that are not absolute are refused with a message.
- "Not logged in" clears after you sign in, without a reload.
- The account list is now per computer: projects cannot change it and Settings Sync does not copy it.

## 1.2.2

- New logo.

## 1.2.1

- First Marketplace release, as Swapsy.
