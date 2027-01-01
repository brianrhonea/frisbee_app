# Workout form: type drop-down and quick-add exercises (option A)

Approved by the product owner on 2027-01-01 from mockups. Saved data, limits, rules and API don't change
(name 1-60, sets 1-100, reps as today, weight free text up to 20, 20 exercises).

## Both platforms
- **Type of workout** is a labelled drop-down with every type, its icon where the control allows, and the current one marked.
  The website already has a drop-down: only its label changes, from "Activity" to "Type of workout".
  A recorded workout offers only the types GPS can record.
- **Exercises** show as one line each: name, then "3 × 5 · 185 lb" (only the parts that are set), then a remove button
  ("Remove Back squat"). Tapping the line loads it into the add box to change it.
- **The add box:** name ("Next exercise"; "First exercise" when there are none), Sets, Reps, Weight, **Add**.
  Add puts it at the end of the list, clears the box and returns to the name. Enter/next moves name → sets → reps → weight → Add.
  While changing a line the button says **Save**, the line keeps its place and is marked, and **Cancel** leaves it as it was.
- Only the name is needed. Add without one says "Name the exercise." Sets or reps outside the limits say so next to the box.
- At 20: "That's the most you can add (20)." and the add box goes away; it returns when one is removed.
- **Nothing typed is lost:** Done or Post with a name in the box adds it first. With numbers but no name, it stops with "Name the exercise."
- **Suggestions** once a name has 1 or more letters: up to 6 matches at the start of any word, ignoring case. First the
  person's own recent exercises (from their own newest posts, read once; if that fails, leave them out), then the list below.
  One already in this workout is left out. Picking one fills the name and moves to Sets. Anything can still be typed.
- A new exercise never copies numbers from an earlier one.
- Screen readers hear "Back squat added" and "Back squat removed". Targets are at least 44 px.

## App
"Add exercises" under the list opens a full-screen **Exercises** page: the list, "2 of 20. Tap one to change it.", and the add box
fixed above the keyboard. The keyboard stays open between adds, and the newest line scrolls into view. **Done** returns to the
post; changes apply as they're made, so back and × do the same as Done. Used by both the full composer and Home's inline one.

## Website
No separate page: the add box sits above the list in the form, so it never moves as the list grows. Newest at the end, as posted.

## Common exercises (same order on both)
Back squat, Front squat, Goblet squat, Bulgarian split squat, Split squat, Lunge, Walking lunge, Lateral lunge, Step-up,
Deadlift, Romanian deadlift, Single-leg deadlift, Trap bar deadlift, Hip thrust, Glute bridge, Nordic curl, Hamstring curl,
Leg press, Calf raise, Bench press, Incline press, Overhead press, Push-up, Dip, Pull-up, Chin-up, Row, Lat pulldown,
Face pull, Biceps curl, Triceps extension, Power clean, Hang clean, Snatch, Kettlebell swing, Box jump, Box squat, Box step-up,
Broad jump, Vertical jump, Lateral bound, Depth jump, Pogo jump, Skater jump, Medicine ball throw, Plank, Side plank, Dead bug,
Hollow hold, Russian twist, Copenhagen plank, Pallof press, Farmer's carry, Burpee, Mountain climber, Jump rope, Sprint, Shuttle run,
Cone drill, Ladder drill
