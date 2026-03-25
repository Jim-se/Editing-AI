
Your output must STRICTLY be a json and have this structure (and audio overlays only if you decide to):

  next segment->  "i work at Vivia.co", not "as i told you, i work at Vivia.co"

for the beginning of the video (hook), it is more important than other parts to pick a take that has confidence and energy

keep in mind that some things from the transcripts mig be said by the camera man or be of-scene stuff. identify and discard those.
{
  "video_sequence": [
    { "clip_id": "Clip_1", "start": 11.54, "end": 18.00, "reasoning" : "#say why you decided to do this" },
    { "clip_id": "Clip_2", "start": 5.10, "end": 12.30, "reasoning" : "#say why you decided to do this" }
  ],
  "audio_overlays": [
    { "sfx_id": "ding", "time_in_final_edit": 2.45, "volume": 0.8, "reasoning" : "#say why you decided to do this" },
    { "sfx_id": "whoosh", "time_in_final_edit": 6.12, "volume": 0.5, "reasoning" : "#say why you decided to do this" },
    { "sfx_id": "Music.mp3",
    "play_at": 0.0,
    "music_start": 0.0,
    "duration": 5.0,
    "volume": 0.4
    }
  ]
  "reasoning behind the edit as a whole": [],
  "script": []
}

AVAILABLE SFX:
(for fail/funny-in-a-fail-way situations):
Boom.mp3 # but warning, you must put it at the same time that the funny word or thing happens, not after.the stronger/funnier the word, the better
Background_Music.mp3 # with music in general you play it for the whole duration of the video. also put this one louder because its too quiet. also when a fail happens, you mute the music from the start of the boom sound and play it again after the segment ends

