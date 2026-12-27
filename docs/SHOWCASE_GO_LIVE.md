# Putting the new profile page live

For the owner, on the main PC, in PowerShell. Start only when pull request 485 is merged. Nothing is public before step 6.
There are three places to stop and look. The way back is at the end.

This page names no private project. The list of private names and levels to check is in the private handover note.
Fill in the first line below with the private showcase folder, the one that holds `levels.json`. Keep the same window open for all
steps; in a new one, run these three lines again.

```powershell
$data = "THE PRIVATE SHOWCASE FOLDER"
$tool = "$HOME\showcase-tool"
$py = "$tool\.venv\Scripts\python.exe"
```

## 1. Get the tool

```powershell
git clone https://github.com/Chris0Jeky/CommitAtlas.git $tool
git -C $tool switch --detach (gh pr view 485 -R Chris0Jeky/CommitAtlas --json mergeCommit --jq .mergeCommit.oid)
py -3 -m venv "$tool\.venv"
& $py -m pip install -r "$tool\showcase\requirements.txt" markdown
```

You see "HEAD is now at" with the merge commit, then "Successfully installed". Python must be 3.12 or newer.
The tool stays on this commit, so later changes to CommitAtlas do not change your page.

## 2. Settle the words and levels

```powershell
notepad "$data\levels.json"
```

- Every private project has the level you want. Projects you do not list get the `default` level.
- Every public name and line is one you want strangers to read.
- `profile.links` holds `["Portfolio", "https://chris0jeky.github.io/CV_and_Portfolio/"]`, so your portfolio stays one click away.
- `send` names the profile repository and an address that ends in `@users.noreply.github.com`.

Settle the levels now. The first upload fixes the rough private numbers of the past year, and they never change afterwards.

## 3. Make the page without sending it

```powershell
& $py "$tool\showcase\update.py" $data
```

The last line says `'result': 'checked, not sent'`. It can take a long time, because it reads every repository.
If it says `failed`, stop: the reason is in the same line, and the live page has not changed.

## 4. Stop and look: the page on your own machine

```powershell
$look = "$data\look"
Remove-Item $look -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory "$look\assets" | Out-Null
Copy-Item "$data\out" "$look\assets\showcase" -Recurse
& $py -c "import markdown,sys; t=open(sys.argv[1]+'/assets/showcase/README.md',encoding='utf-8').read().replace('<details>','<details markdown=1>'); open(sys.argv[1]+'/index.html','w',encoding='utf-8').write('<meta charset=utf-8><body style=max-width:846px;margin:auto>'+markdown.markdown(t,extensions=['md_in_html']))" $look
Start-Process "$look\index.html"
```

Your browser opens the whole new page. Read every name, line and number, and open each "See" line. Click Portfolio.
The new page replaces all of today's text. The pictures follow the light or dark setting of your PC; the background here stays white.

Go on only if you want exactly this to be public. Otherwise change `levels.json` and repeat step 3.

## 5. Stop and choose: GitHub's own count of your private work

This is separate from the new page. On <https://github.com/Chris0Jeky>, signed in, click **Contribution settings** above the
contribution calendar, then **Private contributions**.

| Choice | What visitors see |
| --- | --- |
| On, as on 27 December 2026 | The exact number of private contributions for each day and month, from all private projects, hidden ones too. No names. |
| Off | Public contributions only. The calendar looks much emptier. |

With it on, a reader can subtract the private cards from GitHub's exact count and learn much more than the rough number on the
new page tells. With it off, only the rough number remains. Check the choice in a private browser window, where you are signed out.

## 6. Send it

First mark today's page and stop the old refresh, which would write into the new page:

```powershell
$old = gh api repos/Chris0Jeky/Chris0Jeky/git/ref/heads/main --jq .object.sha
gh api repos/Chris0Jeky/Chris0Jeky/git/refs -f ref=refs/tags/before-showcase -f sha=$old --jq .ref
gh workflow disable commitatlas.yml -R Chris0Jeky/Chris0Jeky
gh workflow disable tests.yml -R Chris0Jeky/Chris0Jeky
```

You see `refs/tags/before-showcase` and two lines that say the workflows are disabled. Then send:

```powershell
& $py "$tool\showcase\update.py" $data --send
```

The last line says `'result': 'sent'`. It collects again, so numbers can be a little newer than in step 4.

## 7. Stop and look: the live page

Open <https://github.com/Chris0Jeky> in a private window, and on your phone. You see the new page, and Portfolio opens your portfolio.
If pictures are missing, wait a minute and reload. If anything is wrong, use "Back to the old page".

Now copy `sent.json` from the private folder to your backup, and again whenever it changes, about every four weeks. A missing or
outdated copy can stop later uploads. Send from this PC only.

## 8. Keep it fresh, only after step 7 looks right

```powershell
$run = New-ScheduledTaskAction -Execute $py -Argument "`"$tool\showcase\update.py`" `"$data`" --send"
$when = New-ScheduledTaskTrigger -Daily -At 6am
$how = New-ScheduledTaskSettingsSet -StartWhenAvailable
Register-ScheduledTask -TaskName "Profile showcase" -Action $run -Trigger $when -Settings $how
```

You see the task with the state Ready. The next day the page has another look, and `status.json` in the private folder says `sent`.
If a run fails, the live page stays as it was.

## Back to the old page

```powershell
Disable-ScheduledTask -TaskName "Profile showcase"
$back = "$env:TEMP\profile-back-$(Get-Date -Format yyyyMMddHHmmss)"
git clone https://github.com/Chris0Jeky/Chris0Jeky.git $back
git -C $back rm -r -q assets/showcase
git -C $back checkout before-showcase -- .
git -C $back commit -m "Go back to the earlier profile page"
git -C $back push origin main
gh workflow enable tests.yml -R Chris0Jeky/Chris0Jeky
gh workflow enable commitatlas.yml -R Chris0Jeky/Chris0Jeky
gh workflow run commitatlas.yml -R Chris0Jeky/Chris0Jeky
```

If step 8 was never done, the first line reports an error you can ignore. Within a few minutes the old page is back, and the last
command brings its numbers up to date.

What was public stays in the history of the profile repository, and other people may have copies. Going back does not undo that.
Keep `sent.json`: if you go live again without it, the rough numbers can change, and nothing stops the upload.
