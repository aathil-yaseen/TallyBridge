package lk.tallybridge.correction;

import java.security.Principal;
import java.util.List;

import lk.tallybridge.matching.ProblemType;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The user always comes from the login, never from the request itself. */
@RestController
@RequestMapping("/api/corrections")
class CorrectionController {

	private final CorrectionService correctionService;

	CorrectionController(CorrectionService correctionService) {
		this.correctionService = correctionService;
	}

	record Proposal(ProblemType type, String source, String reference, String reason) {
	}

	record Reversal(String reason) {
	}

	record Rejection(String note) {
	}

	@GetMapping
	List<Correction> all() {
		return correctionService.findAll();
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	Correction propose(Principal user, @RequestBody Proposal proposal) {
		return correctionService.propose(user.getName(), proposal.type(), proposal.source(), proposal.reference(), proposal.reason());
	}

	@PostMapping("/{id}/approve")
	Correction approve(Principal user, @PathVariable long id) {
		return correctionService.approve(user.getName(), id);
	}

	@PostMapping("/{id}/reject")
	Correction reject(Principal user, @PathVariable long id, @RequestBody Rejection rejection) {
		return correctionService.reject(user.getName(), id, rejection.note());
	}

	@PostMapping("/{id}/reverse")
	@ResponseStatus(HttpStatus.CREATED)
	Correction reverse(Principal user, @PathVariable long id, @RequestBody Reversal reversal) {
		return correctionService.proposeReversal(user.getName(), id, reversal.reason());
	}

}
