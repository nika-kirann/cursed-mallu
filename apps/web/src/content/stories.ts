export interface Story {
  slug: string;
  title: string;
  malayalam: string;
  place: string;
  opening: string;
  text: string[];
}

/** Original stories set in the game's village. Add new ones at the top. */
export const STORIES: Story[] = [
  {
    slug: "the-seventh-lamp",
    title: "The Seventh Lamp",
    malayalam: "ഏഴാമത്തെ വിളക്ക്",
    place: "Village Square",
    opening: "Six lamps stand around the peepal tree. Kunjappan filled them with oil every evening for forty years, and he always counted.",
    text: [
      "Six lamps stand around the peepal tree. Kunjappan filled them with oil every evening for forty years, and he always counted. One, two, three, four, five, six. Then he went home and did not look back, because his father had told him not to.",
      "In the year the river came up to the temple steps, his grandson Biju asked to help. The boy carried the oil can and counted aloud. One, two, three, four, five, six.",
      "“Seven,” said Biju.",
      "Kunjappan kept his eyes on the ground. He asked the boy, very gently, what the seventh lamp looked like.",
      "“Like the others,” said Biju. “But the lady is holding it.”",
      "They walked home by the long path, the old man's hand over the boy's eyes, talking loudly about cricket. Kunjappan never lit the lamps again. He did not need to. Every evening since, all six have been burning when the first person reaches the square.",
      "Nobody in the village counts them.",
    ],
  },
  {
    slug: "locked-from-the-inside",
    title: "Locked From the Inside",
    malayalam: "അകത്തുനിന്ന് പൂട്ടിയ വാതിൽ",
    place: "Haunted Tharavadu",
    opening: "When the surveyor finally broke the front door of the tharavadu, he wrote down two things. The bolt was on the inside. The house was empty.",
    text: [
      "When the surveyor finally broke the front door of the tharavadu, he wrote down two things. The bolt was on the inside. The house was empty.",
      "He was a careful man, so he measured every room. The four walls around the courtyard came to one number from the outside and a different number from the inside. He measured again. The difference was four feet, about the width of a passage.",
      "He knocked along the west wall with the handle of his umbrella. Plaster. Plaster. Plaster. Then a hollow sound, and he smiled, because he liked it when numbers were right.",
      "He knocked twice more to be sure.",
      "From the other side, politely, something knocked twice back.",
      "His report is still in the taluk office. The last line says the property has no legal occupant. The word “legal” is underlined.",
    ],
  },
  {
    slug: "after-the-festival",
    title: "After the Festival",
    malayalam: "ഉത്സവം കഴിഞ്ഞ്",
    place: "Abandoned Temple",
    opening: "The drummers stopped in the middle of a beat. That is the part everyone agrees on.",
    text: [
      "The drummers stopped in the middle of a beat. That is the part everyone agrees on.",
      "There were eleven of them that night, and two hundred people watching, and the pond was full of little floating lamps. Then the oldest drummer lifted his hands, and the other ten lifted theirs, and it was quiet enough to hear the water.",
      "“There are twelve of us playing,” he said.",
      "People left without running, because running felt like a bad idea. They left their sandals and their umbrellas. The priest left the door of the sanctum open, and by morning it was shut.",
      "If you stand in the pillared hall when the wind drops, you can hear a chenda, very soft, keeping time. It is patient. It has been holding the same beat for thirty-one years, waiting for the others to come back in.",
    ],
  },
];
