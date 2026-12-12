# Sual redesign (drop-in)

All 15 screens from the "Sual app design" canvas as React components, with working navigation.

Add one route in your router, for example in App.jsx:

    import SualRedesign from './redesign/SualRedesign';
    <Route path="/redesign" element={<SualRedesign />} />

Then open http://localhost:5173/redesign. The pills at the top jump between screens;
tabs, back/close and main buttons navigate like the real flow.
Use `<SualRedesign frame={false} start="Today" />` to render without the preview frame.
Fonts (Inter, Amiri) are loaded by the component itself.
