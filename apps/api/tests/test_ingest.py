from app.services.ingest import chunk_text, strip_overlaps, whole_sentences


def test_empty_text_gives_no_chunks() -> None:
    assert chunk_text("") == []
    assert chunk_text("   \n\n  ") == []


def test_short_text_is_one_chunk() -> None:
    assert chunk_text("hello world", size=100, overlap=10) == ["hello world"]


def test_long_text_chunks_overlap() -> None:
    text = "abcdefghij" * 50  # 500 chars
    chunks = chunk_text(text, size=200, overlap=50)
    assert all(len(c) <= 200 for c in chunks)
    # consecutive chunks share the overlap region
    assert chunks[0][-50:] == chunks[1][:50]
    # nothing is lost: stitched-together chunks reproduce the source
    stitched = chunks[0] + "".join(c[50:] for c in chunks[1:])
    assert stitched == text


PROSE = " ".join(
    f"Sentence number {i} explains how the coffee shop looks after its machines and its guests."
    for i in range(60)
)


def test_passages_begin_at_a_word_and_end_at_a_sentence() -> None:
    chunks = chunk_text(PROSE)
    assert len(chunks) > 3
    assert all(len(c) <= 1000 for c in chunks)
    words = set(PROSE.split())
    for chunk in chunks:
        assert chunk.split()[0] in words  # never half a word
        assert chunk.endswith(".")
    assert "".join(strip_overlaps(chunks)) == PROSE


def test_a_paragraph_end_wins_over_a_sentence_end() -> None:
    text = "One. Two. Three.\n\n" + "Four is a longer sentence that goes on. " * 3
    assert chunk_text(text, size=30, overlap=5)[0] == "One. Two. Three."


def test_a_window_without_any_stop_still_moves_on() -> None:
    assert chunk_text("x" * 25, size=10, overlap=9)[-1].endswith("x")


def test_old_cuts_in_the_middle_of_a_word_are_moved_for_reading() -> None:
    old = ["A wedding give", "s 2 days. The birth of a child gives 10 days.", " And so on."]
    tidy = whole_sentences(old)
    assert tidy[0] == "A wedding gives 2 days."
    assert "".join(tidy) == "".join(old)


def test_clean_cuts_are_left_alone() -> None:
    clean = ["First sentence. ", "Second sentence. Third.", "\n\nNew paragraph. More."]
    assert whole_sentences(clean) == clean
    assert whole_sentences([]) == []
