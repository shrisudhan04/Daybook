// Made-up files for the Documents and Tickets screenshots: a PDF printed by Chrome, a Word file made with the docx
// library the app itself uses, and a CSV sheet.
import { createRequire } from 'node:module';
import { join } from 'node:path';

const APP = process.env.ONEDESK_DIR || join(process.cwd(), '..');

export async function makeFixtures(browser) {
  const page = await browser.newPage();
  await page.setContent(`<html><body style="font-family:Georgia,serif;padding:48px;color:#222">
    <h1 style="font-size:30px">Holiday itinerary</h1><p style="color:#666">Made-up trip, for the Onedesk manual</p>
    <h2>Day 1: Goa</h2><p>Arrive at 15:05. Check in at the Sea Breeze guest house. Dinner by the beach.</p>
    <h2>Day 2: Old town</h2><p>Walking tour at 9:00. Spice garden in the afternoon.</p>
    <h2>Day 3: Beaches</h2><p>Boat trip at 10:30. Sunset at the fort.</p>
    <table style="border-collapse:collapse;margin-top:24px" border="1" cellpadding="8"><tr><th>Item</th><th>Booked</th></tr>
    <tr><td>Flight</td><td>Yes</td></tr><tr><td>Guest house</td><td>Yes</td></tr><tr><td>Boat trip</td><td>Not yet</td></tr></table>
    </body></html>`);
  const pdf = await page.pdf({ format: 'A4' });
  // A made-up train ticket, laid out like an e-ticket, for the Tickets video to read.
  const d = new Date(Date.now() + 9 * 864e5);
  const day = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
  await page.setContent(`<html><body style="font-family:Arial,sans-serif;padding:40px;font-size:14px">
    <h2>Electronic Reservation Slip (sample for the Onedesk manual)</h2>
    <p>PNR: 8406 215 377</p><p>Train: 12607 Sample Express</p>
    <p>From: Chennai Central (MAS) To: Coimbatore (CBE)</p>
    <p>Departure: ${day} 06:10</p><p>Arrival: ${day} 13:20</p>
    <p>Passenger: Alex, Coach C2, Seat 41</p></body></html>`);
  const ticket = await page.pdf({ format: 'A4' });
  await page.close();

  const require = createRequire(join(APP, 'package.json'));
  const { Document, Packer, Paragraph, HeadingLevel, TextRun } = require('docx');
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Packing list', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ children: [new TextRun('A made-up list for the Onedesk manual.')] }),
          new Paragraph({ text: 'Clothes', heading: HeadingLevel.HEADING_2 }),
          ...['Light shirts', 'Swimwear', 'Sandals', 'Rain jacket'].map((t) => new Paragraph({ text: t, bullet: { level: 0 } })),
          new Paragraph({ text: 'Documents', heading: HeadingLevel.HEADING_2 }),
          ...['Tickets (in Onedesk)', 'ID card', 'Hotel booking'].map((t) => new Paragraph({ text: t, bullet: { level: 0 } })),
        ],
      },
    ],
  });
  const docx = await Packer.toBuffer(doc);
  const csv = 'Item,Planned,Spent\nFlights,9000,8650\nGuest house,7500,7500\nFood,6000,2100\nActivities,4000,1200\n';
  return { pdfBytes: [...pdf], ticketBytes: [...ticket], docxBytes: [...docx], csvBytes: [...Buffer.from(csv)] };
}
