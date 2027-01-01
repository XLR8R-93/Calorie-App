# Calories

A private calorie and exercise tracker that runs as a Home Screen app on iPhone. It has no accounts, ads or server. Everything entered stays on the phone.

**App:** https://xlr8r-93.github.io/Calorie-App/

## Put it on an iPhone

1. Open the link above in Safari.
2. Tap Share, then **Add to Home Screen**, then **Add**.
3. Open **Calories** from the Home Screen and fill in the details there, not in Safari. The two don't share data.

Updates arrive by themselves. The data exists only on that phone, so use **Profile > Back up** now and then and save the file to Files.

## Work on it

```
npm install
npm run dev        # local copy
npm test           # calculations and data
npm run build && npm run e2e   # whole app in Safari's engine and Chrome
```

Every push to `main` is tested and then published by GitHub Actions. How the numbers are worked out and where the food lists come from: [docs/rules.md](docs/rules.md).

Inside the code, energy is always in kcal. The screens call it "cals".
