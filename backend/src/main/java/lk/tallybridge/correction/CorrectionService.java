package lk.tallybridge.correction;

import java.util.List;

import lk.tallybridge.correction.Correction.Status;
import lk.tallybridge.ledger.Journal;
import lk.tallybridge.ledger.Ledger;
import lk.tallybridge.matching.MatchingReport.Problem;
import lk.tallybridge.matching.MatchingService;
import lk.tallybridge.matching.ProblemType;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** One person proposes, another person decides. Only an approved correction reaches the ledger. */
@Service
public class CorrectionService {

	private static final int MAX_TEXT_LENGTH = 500;

	private final CorrectionRepository corrections;
	private final MatchingService matchingService;
	private final Ledger ledger;

	CorrectionService(CorrectionRepository corrections, MatchingService matchingService, Ledger ledger) {
		this.corrections = corrections;
		this.matchingService = matchingService;
		this.ledger = ledger;
	}

	/** The amount comes from the matcher, never from the user. */
	@Transactional
	public Correction propose(String user, ProblemType type, String source, String reference, String reason) {
		requireText("reason", reason);
		Problem problem = matchingService.match().problems().stream()
				.filter(found -> found.type() == type && found.source().equals(source)
						&& found.reference().equals(reference))
				.findFirst()
				.orElseThrow(() -> refuse(HttpStatus.NOT_FOUND, "There is no such problem. Check type, source and reference"));
		if (problem.amount().isZero() || CorrectionRules.journalFor(type, problem.amount()).isEmpty()) {
			throw refuse(HttpStatus.BAD_REQUEST, type + " changes no amounts, so there is nothing to correct in the ledger");
		}

		long id = corrections.insert(type, source, reference, problem.amount(), reason.strip(), user, null)
				.orElseThrow(() -> refuse(HttpStatus.CONFLICT, "This problem already has a correction"));
		return get(id);
	}

	/** Proposes to cancel an approved correction. This also needs another person's approval. */
	@Transactional
	public Correction proposeReversal(String user, long id, String reason) {
		requireText("reason", reason);
		Correction original = corrections.find(id).orElseThrow(() -> notFound(id));
		if (original.status() != Status.APPROVED || original.reversesId() != null) {
			throw refuse(HttpStatus.CONFLICT, "Only an approved correction can be reversed, and not a reversal itself");
		}
		long reversalId = corrections
				.insert(original.problemType(), original.source(), original.reference(), original.amount(),
						reason.strip(), user, id)
				.orElseThrow(() -> refuse(HttpStatus.CONFLICT, "This correction already has a reversal"));
		return get(reversalId);
	}

	/** Approves and writes the journal in one transaction: both happen or neither does. */
	@Transactional
	public Correction approve(String user, long id) {
		Correction correction = lockForDecision(user, id);
		if (correction.reversesId() == null) {
			requireProblemUnchanged(correction);
		}
		else {
			corrections.markReversed(correction.reversesId());
		}
		ledger.post(id, journalFor(correction));
		corrections.decide(id, Status.APPROVED, user, null);
		return get(id);
	}

	@Transactional
	public Correction reject(String user, long id, String note) {
		requireText("note", note);
		lockForDecision(user, id);
		corrections.decide(id, Status.REJECTED, user, note.strip());
		return get(id);
	}

	@Transactional(readOnly = true)
	public List<Correction> findAll() {
		return corrections.findAll().stream().map(this::withLines).toList();
	}

	private Correction lockForDecision(String user, long id) {
		Correction correction = corrections.findAndLock(id).orElseThrow(() -> notFound(id));
		if (correction.status() != Status.PROPOSED) {
			throw refuse(HttpStatus.CONFLICT, "This correction is already " + correction.status());
		}
		if (correction.proposedBy().equals(user)) {
			throw refuse(HttpStatus.FORBIDDEN, "You proposed this correction, so another person must decide");
		}
		return correction;
	}

	/** New files may have arrived since the proposal, so look again before writing in the ledger. */
	private void requireProblemUnchanged(Correction correction) {
		boolean unchanged = matchingService.match().problems().stream()
				.anyMatch(problem -> problem.type() == correction.problemType()
						&& problem.source().equals(correction.source())
						&& problem.reference().equals(correction.reference())
						&& problem.amount().equals(correction.amount()));
		if (!unchanged) {
			throw refuse(HttpStatus.CONFLICT, "The problem has changed since this was proposed. Reject it and propose again");
		}
	}

	private Correction get(long id) {
		return withLines(corrections.find(id).orElseThrow());
	}

	private Correction withLines(Correction correction) {
		Journal journal = ledger.findByCorrection(correction.id()).orElseGet(() -> journalFor(correction));
		return correction.withLines(journal.lines());
	}

	/** A reversal is the exact opposite of what was written in the ledger. */
	private Journal journalFor(Correction correction) {
		if (correction.reversesId() != null) {
			return ledger.findByCorrection(correction.reversesId()).orElseThrow().reversed();
		}
		return CorrectionRules.journalFor(correction.problemType(), correction.amount()).orElseThrow();
	}

	private static void requireText(String name, String text) {
		if (text == null || text.isBlank() || text.length() > MAX_TEXT_LENGTH || text.indexOf('\0') >= 0) {
			throw refuse(HttpStatus.BAD_REQUEST, name + " is required and can have at most " + MAX_TEXT_LENGTH + " letters");
		}
	}

	private static ResponseStatusException notFound(long id) {
		return refuse(HttpStatus.NOT_FOUND, "There is no correction " + id);
	}

	private static ResponseStatusException refuse(HttpStatus status, String message) {
		return new ResponseStatusException(status, message);
	}

}
