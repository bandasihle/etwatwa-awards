# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Fans (primary):** residents of Etwatwa and wider Ekurhuleni, mostly on budget Android phones and mobile data. They arrive from a link Etwatwa TV posts on Facebook (62K followers) or that a friend shares on WhatsApp. They vote for people they know personally: their DJ, taxi driver, neighbour, school, councillor. Then they share the link so others vote too.
- **Admins:** 1–3 people at Etwatwa TV, working from a phone or laptop. They enter finalists, control the voting lock, watch the tallies, review flagged votes and post leaderboard graphics to Facebook.

## Product Purpose
The site replaces the Google Forms that Etwatwa TV used for the Etwatwa TV Entertainment Awards. It gives fair, one-vote-per-category public voting with live tallies, so nobody counts by hand and nobody can question the result. Success means fans trust the result, vote across many categories, and share the link.

## Positioning
A community TV channel's own awards, about real local people. One Google account gets one free vote per category, enforced in the database. Etwatwa TV already had to post a statement defending the fairness of its Google Form process, and this answers that.

## Operating Context
- Nominations run on Etwatwa TV's Google Form and close on 17 December 2026. Etwatwa TV picks the finalists.
- Voting is locked until 17 December 2026, 00:00 SAST. Admins can force it locked or open.
- Fans hear about it on Facebook and WhatsApp. Etwatwa TV posts square graphics generated from the admin.
- There is an awards ceremony where the winners are announced.

## Capabilities and Constraints
- There are 22 categories, listed in research/facebook-findings.md.
- Sign-in is Google only. No name or email is stored (POPIA).
- Results can be hidden, top 3 only, or live.
- Paid votes are planned for a later phase (docs/plan.md section 2a). They are not in this build.
- The site runs on Vercel with Postgres, in vanilla HTML/CSS/JS, with a strict CSP: no inline scripts or styles.
- Pages must load fast on cheap phones over 3G.

## Brand Commitments
- Etwatwa TV's logo: the "ETWATWA" wordmark and a yellow "TV" set (we only have a cropped screenshot; the original file is still to come).
- Their colours: royal blue, gold/yellow and navy, as on their awards artwork.
- "Built and run by Sihle Banda for Etwatwa TV."
- Copy is plain English and confident. Nothing reads as unfinished or "we suggest". Kasi vocabulary is welcome where it's natural (kasi, Ext numbers).

## Evidence on Hand
- The logo crop is in client-doc/assets/ and public/img/. The awards artwork screenshot is research/fb-awards-artwork.jpg.
- **Finalists are not known yet.** The demo uses placeholder names and must say so. There are no nominee photos.
- Never invent vote counts, testimonials, sponsors or prizes.

## Product Principles
1. Fairness has to be visible: one vote per category, and say how it's enforced.
2. Each finalist is a real neighbour. Treat them with pride, not as rows in a list.
3. Make it light on data and work on a budget Android phone first.
4. Sharing is part of voting.
5. Admins should never have to count anything by hand.

## Accessibility & Inclusion
Many users have older phones, small screens and mixed English literacy. Use short, plain words, large tap targets and readable contrast in bright outdoor light.
